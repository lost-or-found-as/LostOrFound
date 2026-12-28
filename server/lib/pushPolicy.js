"use strict";
// T1.9CG: when a push goes out. Approved 06.12.2026:
// - new possible matches: at most one push per case per 3 hours (sent by lib/matchPush.js);
// - chat: a push for the first unread message; while that one is unread, at most one more per
//   conversation per 15 minutes;
// - at most 20 pushes per person per day and 5 per 10 minutes; over that the notice stays in the app;
// - quiet hours 22–07 in the phone's time zone for matches, nearby alerts, thanks and replies;
//   chat, QR tags, observations on your case and closing a case still come;
// - three switches (matches and messages, nearby, bonus and tips); account and safety notices always;
// - flood guard: over 500 pushes in 5 minutes stops everything that can wait for 15 minutes and
//   raises an alarm (Sentry and admin e-mail). Many failed pushes raise an alarm too.
// The notice itself is always stored in the app; only the push is held back.
const { message } = require("./messages");

const RULES = Object.freeze({
  dailyCap: 20,
  burstMax: 5,
  burstMinutes: 10,
  chatGapMinutes: 15,
  matchGapHours: 3,
  quietStart: 22,
  quietEnd: 7,
  defaultTimeZone: "Europe/Oslo",
  floodMax: 500,
  floodMinutes: 5,
  floodPauseMinutes: 15,
  failureRate: 0.2,
  failureMinSent: 20,
});

// category: which switch turns it off ("account" cannot be switched off).
// kind: ALWAYS (no cap, no quiet hours), CHAT (spaced, also at night), QUIET (capped, not at night).
const TYPES = Object.freeze({
  MATCH_CONFIRMED: ["matches", "ALWAYS"],
  RESOLUTION_CONFIRMED: ["matches", "ALWAYS"],
  RESOLUTION_PROPOSED: ["matches", "ALWAYS"],
  RESOLUTION_REJECTED: ["matches", "ALWAYS"],
  AREA_ALERT_OBSERVATION: ["matches", "ALWAYS"],
  TAG_MESSAGE: ["matches", "ALWAYS"],
  NEW_MESSAGE: ["matches", "CHAT"],
  OBSERVATION_MESSAGE: ["matches", "CHAT"],
  NEW_MATCH: ["matches", "QUIET"],
  OBSERVATION_STATUS: ["matches", "QUIET"],
  THANKS_RECEIVED: ["bonus", "QUIET"],
  FEEDBACK_REPLY: ["bonus", "QUIET"],
  BONUS_AWARDED: ["bonus", "QUIET"],
  WEEKLY_STATUS: ["bonus", "QUIET"],
  AREA_ALERT: ["nearby", "QUIET"],
  GEO_ALERT: ["nearby", "QUIET"],
  PUSH_TEST: ["account", "ALWAYS"],
  IMAGE_HELD: ["account", "ALWAYS"],
  IMAGE_RELEASED: ["account", "ALWAYS"],
  TRUST_REJECTION_PATTERN: ["account", "ALWAYS"],
  REPORT_HIDDEN: ["account", "ALWAYS"],
  SAFETY_REPORT: ["account", "ALWAYS"],
  CONTENT_REPORT: ["account", "ALWAYS"],
  FEEDBACK: ["account", "ALWAYS"],
});

const CATEGORIES = Object.freeze(["matches", "nearby", "bonus"]);

function classify(type) {
  const t = String(type || "").toUpperCase();
  if (TYPES[t]) return { category: TYPES[t][0], kind: TYPES[t][1] };
  if (t.startsWith("TRUST_")) return { category: "matches", kind: "CHAT" };
  return { category: "matches", kind: "QUIET" };
}

function validTimeZone(tz) {
  if (!tz || typeof tz !== "string" || tz.length > 64 || !/^[A-Za-z0-9_+/-]+$/.test(tz)) return null;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

function localHour(now, timeZone) {
  const tz = validTimeZone(timeZone) || RULES.defaultTimeZone;
  const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }).format(new Date(now));
  return Number(h) % 24;
}

function isQuietHour(now, timeZone) {
  const h = localHour(now, timeZone);
  return h >= RULES.quietStart || h < RULES.quietEnd;
}

/**
 * The decision for one push. Pure: everything it needs is passed in.
 * prefs: { matches, nearby, bonus } (missing = on). Times in ms.
 */
function decidePush({ type, now = Date.now(), timeZone, prefs, sentLastDay = 0, sentLastBurst = 0, chatPushedUnreadAt = null, floodPaused = false }) {
  const { category, kind } = classify(type);
  if (category !== "account" && prefs && prefs[category] === false) return { send: false, reason: "SWITCHED_OFF", category, kind };
  if (kind === "ALWAYS") return { send: true, category, kind };
  if (floodPaused) return { send: false, reason: "FLOOD_GUARD", category, kind };
  if (kind === "QUIET" && isQuietHour(now, timeZone)) return { send: false, reason: "QUIET_HOURS", category, kind };
  if (sentLastDay >= RULES.dailyCap) return { send: false, reason: "DAILY_CAP", category, kind };
  if (sentLastBurst >= RULES.burstMax) return { send: false, reason: "BURST", category, kind };
  if (kind === "CHAT" && chatPushedUnreadAt && now - chatPushedUnreadAt < RULES.chatGapMinutes * 60 * 1000)
    return { send: false, reason: "CHAT_RECENT", category, kind };
  return { send: true, category, kind };
}

/** True when a case's match push may go again (3 hours after the last one). */
function matchPushDue(lastPushAt, now = Date.now()) {
  if (!lastPushAt) return true;
  return now - Date.parse(lastPushAt) >= RULES.matchGapHours * 3600 * 1000;
}

// ---- Flood guard and failure alarm (in memory, per server process) ----
const flood = { stamps: [], pausedUntil: 0 };
const failures = { windowStart: 0, sent: 0, failed: 0, alerted: false };
let alarmHandler = defaultAlarm;

function floodPaused(now = Date.now()) {
  return now < flood.pausedUntil;
}

function noteSent(count, now = Date.now()) {
  if (!(count > 0)) return;
  const windowMs = RULES.floodMinutes * 60 * 1000;
  flood.stamps.push({ at: now, count });
  flood.stamps = flood.stamps.filter((s) => now - s.at < windowMs);
  const total = flood.stamps.reduce((sum, s) => sum + s.count, 0);
  if (total > RULES.floodMax && !floodPaused(now)) {
    flood.pausedUntil = now + RULES.floodPauseMinutes * 60 * 1000;
    alarmHandler("PUSH_FLOOD_GUARD", { sentInWindow: total, minutes: RULES.floodMinutes, pauseMinutes: RULES.floodPauseMinutes });
  }
}

function noteTickets(ok, failed, now = Date.now()) {
  if (now - failures.windowStart >= 3600 * 1000) Object.assign(failures, { windowStart: now, sent: 0, failed: 0, alerted: false });
  failures.sent += ok + failed;
  failures.failed += failed;
  if (!failures.alerted && failures.sent >= RULES.failureMinSent && failures.failed / failures.sent > RULES.failureRate) {
    failures.alerted = true;
    alarmHandler("PUSH_FAILURE_RATE", { sent: failures.sent, failed: failures.failed });
  }
}

function resetGuards() {
  flood.stamps = [];
  flood.pausedUntil = 0;
  Object.assign(failures, { windowStart: 0, sent: 0, failed: 0, alerted: false });
}

function setAlarmHandler(fn) {
  alarmHandler = typeof fn === "function" ? fn : defaultAlarm;
}

function alarmEmailRequest(code, details, env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const to = String(env.ADMIN_ALERT_EMAIL || "").split(",").map((x) => x.trim()).filter(Boolean);
  const from = String(env.ADMIN_ALERT_FROM || "").trim();
  if (!apiKey || !to.length || !from) return null;
  const key = code === "PUSH_FLOOD_GUARD" ? "email.pushFlood" : "email.pushFailures";
  return {
    url: "https://api.resend.com/emails",
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: message("no", `${key}.subject`), text: message("no", `${key}.body`, details) }),
    },
  };
}

function defaultAlarm(code, details) {
  console.error(`[push][alarm] ${code}`, details);
  try {
    require("./sentry").captureAlarm(code, JSON.stringify(details));
  } catch (e) {
    console.warn("[push][alarm] sentry failed", e?.message ?? e);
  }
  const req = alarmEmailRequest(code, details);
  if (req) fetch(req.url, req.init).catch((e) => console.warn("[push][alarm] e-mail failed", e?.message ?? e));
}

// ---- Loading what the decision needs ----
async function loadPrefs(supa, userId) {
  try {
    const q = await supa.from("push_preferences").select("matches,nearby,bonus").eq("user_id", userId).maybeSingle();
    if (q.error || !q.data) return null;
    return q.data;
  } catch {
    return null;
  }
}

async function countSent(supa, userId, sinceMs) {
  try {
    const q = await supa
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("push_sent_at", new Date(sinceMs).toISOString());
    return q.error ? 0 : Number(q.count || 0);
  } catch {
    return 0;
  }
}

/** When this chat last got a push that is still unread (other than this notice). */
async function chatPushedUnreadAt(supa, { userId, type, entityId, notificationId }) {
  try {
    let q = supa
      .from("notifications")
      .select("id,push_sent_at")
      .eq("user_id", userId)
      .eq("type", type)
      .eq("entity_id", entityId)
      .is("read_at", null)
      .not("push_sent_at", "is", null)
      .order("push_sent_at", { ascending: false })
      .limit(2);
    const r = await q;
    if (r.error) return null;
    const row = (r.data || []).find((x) => x.id !== notificationId);
    return row ? Date.parse(row.push_sent_at) : null;
  } catch {
    return null;
  }
}

async function unreadCount(supa, { userId, type, entityId }) {
  try {
    const q = await supa
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("type", type)
      .eq("entity_id", entityId)
      .is("read_at", null);
    return q.error ? 1 : Math.max(1, Number(q.count || 1));
  } catch {
    return 1;
  }
}

/** Loads the facts and decides. Any failed lookup counts as nothing found (the push goes). */
async function checkPush(supa, { userId, type, entityId, notificationId, timeZone, now = Date.now() }) {
  const { kind } = classify(type);
  const prefs = await loadPrefs(supa, userId);
  if (kind === "ALWAYS") return decidePush({ type, now, timeZone, prefs });
  const [sentLastDay, sentLastBurst, chatAt] = await Promise.all([
    countSent(supa, userId, now - 24 * 3600 * 1000),
    countSent(supa, userId, now - RULES.burstMinutes * 60 * 1000),
    kind === "CHAT" ? chatPushedUnreadAt(supa, { userId, type, entityId, notificationId }) : Promise.resolve(null),
  ]);
  return decidePush({ type, now, timeZone, prefs, sentLastDay, sentLastBurst, chatPushedUnreadAt: chatAt, floodPaused: floodPaused(now) });
}

module.exports = {
  RULES,
  CATEGORIES,
  classify,
  validTimeZone,
  isQuietHour,
  decidePush,
  matchPushDue,
  checkPush,
  loadPrefs,
  unreadCount,
  floodPaused,
  noteSent,
  noteTickets,
  resetGuards,
  setAlarmHandler,
  alarmEmailRequest,
};
