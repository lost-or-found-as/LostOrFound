"use strict";
// T1.9DL: weekly status for case owners. Counts are numbers only, never who:
//   views      – the other party opened a match with the case in the app
//   linkOpens  – the shared page was opened in a browser (link previews and bots left out)
//   nearby     – nearby notices sent about the case (area alerts)
// Each viewer counts once per case per day (kept in memory; a restart may count a viewer twice).
// Sunday between 18:00 and 22:00 in the owner's own time zone (from their phone; Oslo when
// unknown) the owner of each open lost case gets a short push with last week's numbers (none
// when all are zero), at most one per case per 6 days. Found cases show the numbers in the app.
const crypto = require("crypto");
const { SUPPORTED_LANGUAGES } = require("./languages");
const { message } = require("./messages");
const { reportItemText } = require("./reportItemText");

const DAY_MS = 24 * 3600 * 1000;
const CHECK_EVERY_MS = 15 * 60 * 1000;
const SEND_WEEKDAY = 0; // Sunday
const SEND_HOUR = 18;
const SEND_UNTIL_HOUR = 22; // quiet hours start at 22
const DEFAULT_TIME_ZONE = "Europe/Oslo";
const RESEND_GAP_MS = 6 * DAY_MS;
const EXPIRY_SOON_MS = 3 * DAY_MS;
const MIN_CASE_AGE_MS = 2 * DAY_MS;
const BATCH = 500;
const SEEN_MAX = 50000;

const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|telegram|discord|slack|twitter|linkedin|skype|preview|embedly|quora|pinterest|vkshare|headless|curl|wget|python|node-fetch|axios/i;
function isBot(userAgent) {
  const ua = String(userAgent || "");
  return !ua || BOT_RE.test(ua);
}

/** A salted hash for a browser visitor: never the address itself. */
function visitorKey(ip, userAgent, env = process.env) {
  const salt = String(env.CONTENT_REPORT_SALT || env.SUPABASE_URL || "lof");
  return "v:" + crypto.createHash("sha256").update(`${salt}|${ip || ""}|${userAgent || ""}`).digest("hex").slice(0, 24);
}

function osloParts(now = Date.now(), timeZone = DEFAULT_TIME_ZONE) {
  let zone = timeZone || DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
  } catch {
    zone = DEFAULT_TIME_ZONE;
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday };
}

const seen = { day: null, keys: new Set() };
/** True the first time this viewer counts for this case today (pure apart from the memory set). */
function firstToday(reportId, viewer, now = Date.now()) {
  const day = osloParts(now).date;
  if (seen.day !== day || seen.keys.size > SEEN_MAX) {
    seen.day = day;
    seen.keys = new Set();
  }
  const key = `${reportId}|${viewer}`;
  if (seen.keys.has(key)) return false;
  seen.keys.add(key);
  return true;
}

/** Counts one view or link open. Never throws; counting must not break the page. */
async function bumpStat(supa, { reportId, kind, viewer, now = Date.now(), log = console }) {
  try {
    if (!reportId || !viewer || !["view", "link_open"].includes(kind)) return false;
    if (!firstToday(reportId, `${kind}:${viewer}`, now)) return false;
    const r = await supa.rpc("bump_report_stat", { p_report_id: reportId, p_kind: kind });
    if (r.error) {
      // Before the T1.9DL migration the function is missing: nothing to count yet.
      if (!/bump_report_stat/.test(String(r.error.message || ""))) log.warn?.("[case-stats] bump failed", r.error.message);
      return false;
    }
    return true;
  } catch (e) {
    log.warn?.("[case-stats] bump failed", e?.message ?? e);
    return false;
  }
}

function osloDayString(ms) {
  return osloParts(ms).date;
}

/** Numbers for the last `days` days and since the case was made. */
async function loadCaseStats(supa, reportId, { days = 7, now = Date.now() } = {}) {
  const since = osloDayString(now - (days - 1) * DAY_MS);
  const rows = await supa.from("report_daily_stats").select("day,views,link_opens").eq("report_id", reportId);
  const list = rows.error ? [] : rows.data || [];
  const sum = (arr, k) => arr.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const recent = list.filter((r) => String(r.day) >= since);
  let nearby = 0;
  let nearbyTotal = 0;
  try {
    const c = await supa.from("geo_alert_campaigns").select("id").eq("report_id", reportId);
    const ids = (c.data || []).map((x) => x.id);
    if (ids.length) {
      const all = await supa.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", ids);
      const week = await supa.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", ids).gte("created_at", new Date(now - days * DAY_MS).toISOString());
      nearbyTotal = Number(all.count || 0);
      nearby = Number(week.count || 0);
    }
  } catch {
    nearby = 0;
  }
  return {
    days,
    views: sum(recent, "views"),
    linkOpens: sum(recent, "link_opens"),
    nearby,
    total: { views: sum(list, "views"), linkOpens: sum(list, "link_opens"), nearby: nearbyTotal },
  };
}

/** Which kind of weekly push, or null for none (pure). */
function weeklyKind(stats, report, now = Date.now()) {
  const week = (stats?.views || 0) + (stats?.linkOpens || 0) + (stats?.nearby || 0);
  const until = Date.parse(report?.visible_until || "");
  const soon = Number.isFinite(until) && until > now && until - now <= EXPIRY_SOON_MS;
  const total = (stats?.total?.views || 0) + (stats?.total?.linkOpens || 0) + (stats?.total?.nearby || 0);
  if (soon && total > 0) return "EXPIRING";
  if (week > 0) return "WEEK";
  return null;
}

function weeklyTexts(kind, stats, report, now = Date.now()) {
  const titles = {};
  const bodies = {};
  const titleValues = {};
  const bodyValues = {};
  const until = Date.parse(report?.visible_until || "");
  const daysLeft = Number.isFinite(until) ? Math.max(1, Math.ceil((until - now) / DAY_MS)) : null;
  const expiring = kind === "EXPIRING";
  const count = expiring ? stats.total.views + stats.total.linkOpens + stats.total.nearby : stats.views + stats.linkOpens + stats.nearby;
  // T1.9GR: «sett 1 gang», not «1 ganger».
  const titleKey = expiring ? "push.weeklyStatus.expiringTitle" : "push.weeklyStatus.title";
  const bodyKey = expiring
    ? (count === 1 ? "push.weeklyStatus.expiringBodyOne" : "push.weeklyStatus.expiringBody")
    : (count === 1 ? "push.weeklyStatus.bodyOne" : "push.weeklyStatus.body");
  for (const l of SUPPORTED_LANGUAGES) {
    const item = reportItemText(report, l) || message(l, "push.weeklyStatus.itemFallback");
    titleValues[l] = expiring ? { item, days: daysLeft } : { item };
    bodyValues[l] = { count };
    titles[l] = message(l, titleKey, titleValues[l]);
    bodies[l] = message(l, bodyKey, bodyValues[l]);
  }
  // T1.9GR: the key and the values per language ride along, so the list in the app shows the
  // notice in the app's language and not in the language the phone had when it was sent.
  Object.defineProperty(titles, "__key", { value: titleKey, enumerable: false });
  Object.defineProperty(titles, "__params", { value: { __byLang: titleValues }, enumerable: false });
  Object.defineProperty(bodies, "__key", { value: bodyKey, enumerable: false });
  Object.defineProperty(bodies, "__params", { value: { __byLang: bodyValues }, enumerable: false });
  return { titles, bodies };
}

const state = { running: false };
/** Sunday 18–22 somewhere on earth: from Sunday 04:00 UTC (UTC+14) to Monday 10:00 UTC (UTC−12). */
function weeklyWindowOpen(now = Date.now()) {
  const d = new Date(now);
  const day = d.getUTCDay();
  const h = d.getUTCHours();
  return (day === 0 && h >= 4) || (day === 1 && h < 10);
}
/** True when it is Sunday 18:00–21:59 in this time zone. */
function weeklyDue(now = Date.now(), timeZone = DEFAULT_TIME_ZONE) {
  const { hour, weekday } = osloParts(now, timeZone);
  return weekday === SEND_WEEKDAY && hour >= SEND_HOUR && hour < SEND_UNTIL_HOUR;
}

/** The time zone of the owner's most recently used phone (Oslo when unknown). */
async function ownerTimeZone(supa, userId, cache) {
  if (cache.has(userId)) return cache.get(userId);
  let zone = DEFAULT_TIME_ZONE;
  try {
    const q = await supa.from("push_installations").select("time_zone,last_seen_at").eq("user_id", userId).eq("active", true).order("last_seen_at", { ascending: false }).limit(1);
    if (!q.error && q.data?.[0]?.time_zone) zone = q.data[0].time_zone;
  } catch {
    zone = DEFAULT_TIME_ZONE;
  }
  cache.set(userId, zone);
  return zone;
}

async function runWeeklyStatus({ supa, notify, now = Date.now(), log = console, force = false }) {
  if (state.running || (!force && !weeklyWindowOpen(now))) return { sent: 0, checked: 0 };
  state.running = true;
  const zones = new Map();
  let sent = 0;
  let checked = 0;
  try {
    const q = await supa
      .from("reports")
      .select("id,user_id,type,category,subcategory_key,subcategory_custom,brand,color,visible_until,created_at")
      .eq("type", "LOST")
      .eq("status", "ACTIVE")
      .is("closed_at", null)
      .is("deleted_at", null)
      .lte("created_at", new Date(now - MIN_CASE_AGE_MS).toISOString())
      .or(`visible_until.is.null,visible_until.gt.${new Date(now).toISOString()}`)
      .limit(BATCH);
    if (q.error) throw q.error;
    const send = notify || require("./userNotify").notifyUser;
    for (const report of q.data || []) {
      if (!force && !weeklyDue(now, await ownerTimeZone(supa, report.user_id, zones))) continue;
      checked++;
      const recent = await supa
        .from("notifications")
        .select("id")
        .eq("type", "WEEKLY_STATUS")
        .eq("entity_id", report.id)
        .gte("created_at", new Date(now - RESEND_GAP_MS).toISOString())
        .limit(1);
      if (recent.error || (recent.data || []).length) continue;
      const stats = await loadCaseStats(supa, report.id, { now });
      const kind = weeklyKind(stats, report, now);
      if (!kind) continue;
      const { titles, bodies } = weeklyTexts(kind, stats, report, now);
      await send({ userId: report.user_id, type: "WEEKLY_STATUS", entityType: "report", entityId: report.id, titles, bodies, data: { reportId: report.id } });
      sent++;
    }
  } catch (e) {
    log.warn?.("[weekly-status] run failed", e?.message ?? e);
  } finally {
    state.running = false;
  }
  if (sent) log.log?.(`[weekly-status] sent ${sent} of ${checked}`);
  return { sent, checked };
}

function scheduleWeeklyStatus({ supa, log = console }) {
  const tick = () => runWeeklyStatus({ supa, log }).catch(() => {});
  const timer = setInterval(tick, CHECK_EVERY_MS);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = {
  isBot, visitorKey, osloParts, firstToday, bumpStat, loadCaseStats, weeklyKind, weeklyTexts, weeklyDue, weeklyWindowOpen, ownerTimeZone,
  runWeeklyStatus, scheduleWeeklyStatus, _state: state, _seen: seen,
};
