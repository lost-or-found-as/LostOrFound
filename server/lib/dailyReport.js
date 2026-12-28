"use strict";
// T1.9CN: the owner's morning report. Every morning at 07:00 (Oslo time) the server e-mails a short
// summary of the last 24 hours: new users and cases, matches, cases solved, photo analyses and their
// cost, pushes, and what is waiting for the admin (reported cases and chats, feedback).
// Counts only, no names, e-mails or places. Anything that needs the admin comes first.
//
// Server settings:
//   DAILY_REPORT_ENABLED=true   the switch (anything else: no report)
//   RESEND_API_KEY, ADMIN_ALERT_EMAIL, ADMIN_ALERT_FROM   the same e-mail settings as the alarms
const { message } = require("./messages");

const DAY_MS = 24 * 60 * 60 * 1000;
const SEND_HOUR = 7;
const TIME_ZONE = "Europe/Oslo";
const CHECK_EVERY_MS = 5 * 60 * 1000;
// Claude Haiku 5.5 list price (USD per million tokens), prompts under 100K. Input is counted at the
// full price although part of it is a cheaper cache read, so the figure is an upper bound.
const PRICE_IN = 0.1;
const PRICE_OUT = 0.5;

function reportEnabled(env = process.env) {
  return String(env.DAILY_REPORT_ENABLED || "").toLowerCase() === "true";
}

/** Oslo date (YYYY-MM-DD) and hour for a moment. */
function osloClock(now = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** True when the report for today is due: 07:00 Oslo or later, and not sent today. */
function reportDue(now, lastSentDate) {
  const { date, hour } = osloClock(now);
  // T1.9DU: only within the hour from 07:00. The «sent today» mark lives in memory, so every
  // deploy or restart later in the day sent the report again (six reports on 11.12).
  return hour === SEND_HOUR && lastSentDate !== date;
}

async function count(q) {
  try {
    const r = await q;
    return r.error ? null : Number(r.count || 0);
  } catch {
    return null;
  }
}

/** Gathers the counts. A count that fails is null (shown as «–»), so one bad table never stops the report. */
async function collectDailyStats(supa, now = Date.now()) {
  const since = new Date(now - DAY_MS).toISOString();
  const head = (table) => supa.from(table).select("id", { count: "exact", head: true });
  const [newAccounts, newLost, newFound, activeLost, activeFound, newMatches, solved, pushes, openContent, openChats, heldPhotos, newFeedback, openFeedback] =
    await Promise.all([
      count(head("profiles").gte("created_at", since)),
      count(head("reports").eq("type", "LOST").gte("created_at", since).is("deleted_at", null)),
      count(head("reports").eq("type", "FOUND").gte("created_at", since).is("deleted_at", null)),
      count(head("reports").eq("type", "LOST").eq("status", "ACTIVE").is("deleted_at", null)),
      count(head("reports").eq("type", "FOUND").eq("status", "ACTIVE").is("deleted_at", null)),
      count(head("matches").gte("created_at", since)),
      count(head("reports").gte("solved_at", since)),
      count(head("notifications").gte("push_sent_at", since)),
      count(head("content_reports").is("handled_at", null)),
      count(head("chat_reports").eq("status", "OPEN")),
      count(head("report_images").eq("moderation_status", "HELD").gte("moderation_checked_at", since)),
      count(head("app_feedback").gte("created_at", since)),
      count(head("app_feedback").eq("status", "NEW")),
    ]);
  let analyses = null;
  let analysesFailed = null;
  let costUsd = null;
  try {
    const r = await supa.from("image_analyses").select("status,input_tokens,output_tokens").gte("created_at", since).limit(10000);
    if (!r.error) {
      const rows = r.data || [];
      analyses = rows.length;
      analysesFailed = rows.filter((x) => x.status === "FAILED").length;
      const tin = rows.reduce((s, x) => s + Number(x.input_tokens || 0), 0);
      const tout = rows.reduce((s, x) => s + Number(x.output_tokens || 0), 0);
      costUsd = (tin * PRICE_IN + tout * PRICE_OUT) / 1e6;
    }
  } catch {}
  // T1.9DP: registration steps since yesterday (Oslo date); {} when the table is missing.
  let funnel = {};
  try {
    funnel = (await require("./funnel").loadFunnel(supa, osloClock(now - DAY_MS).date)) || {};
  } catch {
    funnel = {};
  }
  return {
    funnel,
    newAccounts, newLost, newFound, activeLost, activeFound, newMatches, solved, pushes,
    openContent, openChats, heldPhotos, newFeedback, openFeedback, analyses, analysesFailed, costUsd,
  };
}

const show = (n) => (n == null ? "–" : String(n));

/** T1.9DP: «Registrering (mistet): åpnet 12 → gjenstand 9 → sted 7 → sendt 6 → ferdig 6». */
function funnelLines(funnel, lang = "no") {
  if (!funnel || !Object.keys(funnel).length) return [];
  const lines = ["", message(lang, "email.dailyReport.funnelTitle")];
  for (const flow of ["register_lost", "register_found"]) {
    const f = funnel[flow];
    if (!f) continue;
    lines.push(message(lang, `email.dailyReport.funnel.${flow}`, {
      open: f.open || 0, what: f.what || 0, where: f.where || 0, submit: f.submit || 0, done: f.done || 0, missing: f.missing || 0, fail: f.fail || 0,
    }));
  }
  return lines;
}

/** Subject and plain text, in Norwegian (the report goes to the owner). */
function renderDailyReport(stats, now = Date.now(), lang = "no") {
  const { date } = osloClock(now);
  const waiting = [
    stats.openContent ? message(lang, "email.dailyReport.openContent", { count: stats.openContent }) : "",
    stats.openChats ? message(lang, "email.dailyReport.openChats", { count: stats.openChats }) : "",
    stats.openFeedback ? message(lang, "email.dailyReport.openFeedback", { count: stats.openFeedback }) : "",
    stats.analyses && stats.analysesFailed / stats.analyses > 0.2
      ? message(lang, "email.dailyReport.analysisFailures", { failed: stats.analysesFailed, total: stats.analyses })
      : "",
  ].filter(Boolean);
  const unknown = Object.values(stats).some((v) => v == null);
  const lines = [
    waiting.length ? message(lang, "email.dailyReport.attention") : message(lang, "email.dailyReport.allClear"),
    ...waiting.map((w) => `• ${w}`),
    "",
    message(lang, "email.dailyReport.last24h"),
    message(lang, "email.dailyReport.users", { count: show(stats.newAccounts) }),
    message(lang, "email.dailyReport.cases", { lost: show(stats.newLost), found: show(stats.newFound) }),
    message(lang, "email.dailyReport.matches", { count: show(stats.newMatches) }),
    message(lang, "email.dailyReport.solved", { count: show(stats.solved) }),
    message(lang, "email.dailyReport.pushes", { count: show(stats.pushes) }),
    // T1.9GM: held photos are handled by the automatic check; they no longer wait for the admin.
    message(lang, "email.dailyReport.heldPhotos", { count: show(stats.heldPhotos) }),
    message(lang, "email.dailyReport.analyses", {
      count: show(stats.analyses),
      failed: show(stats.analysesFailed),
      cost: stats.costUsd == null ? "–" : stats.costUsd.toFixed(3),
    }),
    message(lang, "email.dailyReport.newFeedback", { count: show(stats.newFeedback) }),
    ...funnelLines(stats.funnel, lang),
    "",
    message(lang, "email.dailyReport.active", { lost: show(stats.activeLost), found: show(stats.activeFound) }),
    ...(unknown ? ["", message(lang, "email.dailyReport.unknown")] : []),
    "",
    message(lang, "email.dailyReport.footer"),
  ];
  const subjectKey = waiting.length ? "email.dailyReport.subjectAttention" : "email.dailyReport.subject";
  return { subject: message(lang, subjectKey, { date }), text: lines.join("\n") };
}

/** The Resend request, or null when e-mail is not configured. */
function dailyReportRequest({ subject, text }, env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const to = String(env.ADMIN_ALERT_EMAIL || "").split(",").map((x) => x.trim()).filter(Boolean);
  const from = String(env.ADMIN_ALERT_FROM || "").trim();
  if (!apiKey || !to.length || !from) return null;
  return {
    url: "https://api.resend.com/emails",
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
    },
  };
}

const state = { lastSentDate: null, running: false };

/** One check: sends today's report when it is due. Returns SENT, NOT_DUE, DISABLED, NO_EMAIL or FAILED. */
async function runDailyReport({ supa, now = Date.now(), env = process.env, fetchImpl = fetch, log = console } = {}) {
  if (!reportEnabled(env)) return "DISABLED";
  if (!reportDue(now, state.lastSentDate) || state.running) return "NOT_DUE";
  state.running = true;
  try {
    const stats = await collectDailyStats(supa, now);
    const req = dailyReportRequest(renderDailyReport(stats, now), env);
    // Marked as sent first: a failing e-mail is tried again tomorrow, not every five minutes.
    state.lastSentDate = osloClock(now).date;
    if (!req) {
      log.warn("[daily-report] e-mail not configured");
      return "NO_EMAIL";
    }
    const r = await fetchImpl(req.url, req.init);
    if (!r.ok) {
      log.warn("[daily-report] e-mail failed", r.status);
      return "FAILED";
    }
    log.log("[daily-report] sent");
    return "SENT";
  } catch (e) {
    log.warn("[daily-report] failed", e?.message || e);
    return "FAILED";
  } finally {
    state.running = false;
  }
}

/**
 * Starts the check every five minutes. A server that starts after 07:00 sends today's report at
 * once, unless it was already sent before a restart (then the owner gets it twice that day).
 */
function scheduleDailyReport({ supa, env = process.env } = {}) {
  if (!reportEnabled(env)) return null;
  const tick = () => runDailyReport({ supa, env }).catch(() => {});
  const timer = setInterval(tick, CHECK_EVERY_MS);
  if (timer.unref) timer.unref();
  setTimeout(tick, 60 * 1000).unref?.();
  return timer;
}

module.exports = {
  reportEnabled, osloClock, reportDue, collectDailyStats, renderDailyReport, dailyReportRequest, funnelLines,
  runDailyReport, scheduleDailyReport, _state: state,
};
