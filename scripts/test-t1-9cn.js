// scripts/test-t1-9cn.js
// T1.9CN: the owner's morning report (07:00 Oslo time, by e-mail, counts only).
//   node .\scripts\test-t1-9cn.js
"use strict";
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const dr = require(path.join(root, "server/lib/dailyReport.js"));
const no = require(path.join(root, "server/locales/no.json"));
const en = require(path.join(root, "server/locales/en.json"));

// Clock: 06:00 UTC in December is 07:00 in Oslo.
ok(dr.osloClock(Date.parse("2026-12-07T06:00:00Z")).hour === 7, "Oslo hour in winter");
ok(dr.osloClock(Date.parse("2026-06-07T05:00:00Z")).hour === 7, "Oslo hour in summer");
ok(!dr.reportDue(Date.parse("2026-12-07T05:30:00Z"), null), "not due before 07:00");
ok(dr.reportDue(Date.parse("2026-12-07T06:01:00Z"), null), "due after 07:00");
ok(!dr.reportDue(Date.parse("2026-12-07T09:00:00Z"), "2026-12-07"), "once a day");
ok(dr.reportDue(Date.parse("2026-12-08T06:01:00Z"), "2026-12-07"), "again the next day");

// Text.
const zero = { newAccounts: 0, newLost: 0, newFound: 0, activeLost: 3, activeFound: 2, newMatches: 0, solved: 0, pushes: 0,
  openContent: 0, openChats: 0, heldPhotos: 0, newFeedback: 0, openFeedback: 0, analyses: 0, analysesFailed: 0, costUsd: 0 };
const now = Date.parse("2026-12-07T06:01:00Z");
const calm = dr.renderDailyReport(zero, now);
ok(calm.subject === no["email.dailyReport.subject"].replace("{{date}}", "2026-12-07"), "calm subject");
ok(calm.text.startsWith(no["email.dailyReport.allClear"]), "all clear first");
const busy = dr.renderDailyReport({ ...zero, openContent: 2, heldPhotos: 1, analyses: 10, analysesFailed: 5 }, now);
ok(busy.subject.includes("venter"), "attention subject");
ok(busy.text.startsWith(no["email.dailyReport.attention"]) && /• 2 rapporterte saker/.test(busy.text) && /• 5 av 10 bildeanalyser feilet/.test(busy.text), "waiting items first");
const gap = dr.renderDailyReport({ ...zero, pushes: null }, now);
ok(/Push sendt: –/.test(gap.text) && gap.text.includes(no["email.dailyReport.unknown"]), "a missing count shows as a dash");
ok(!/[@]|\d{4} [A-Z]/.test(busy.text), "no e-mails or places");
for (const k of Object.keys(no).filter((k) => k.startsWith("email.dailyReport."))) ok(k in en, `en has ${k}`);

// Sending.
const fakeSupa = () => {
  const chain = (table) => {
    const q = {
      select: () => q, gte: () => q, eq: () => q, is: () => q, limit: () => q,
      then: (res, rej) => Promise.resolve(
        table === "image_analyses"
          ? { data: [{ status: "OK", input_tokens: 7500, output_tokens: 200 }, { status: "FAILED" }], error: null }
          : { count: 2, error: null },
      ).then(res, rej),
    };
    return q;
  };
  return { from: chain };
};
const env = { DAILY_REPORT_ENABLED: "true", RESEND_API_KEY: "k", ADMIN_ALERT_EMAIL: "admin@example.test", ADMIN_ALERT_FROM: "noreply@example.test" };
const quiet = { log() {}, warn() {} };
(async () => {
  dr._state.lastSentDate = null;
  ok((await dr.runDailyReport({ supa: fakeSupa(), now, env: {}, log: quiet })) === "DISABLED", "off unless switched on");
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; };
  ok((await dr.runDailyReport({ supa: fakeSupa(), now, env, fetchImpl, log: quiet })) === "SENT", "sent at 07:00");
  ok(sent.length === 1 && sent[0].to[0] === "admin@example.test", "to the admin");
  ok(/Bildeanalyser: 2 \(1 feilet\), kostnad høyst \$0\.001/.test(sent[0].text), "analysis count and cost");
  ok((await dr.runDailyReport({ supa: fakeSupa(), now: now + 3600e3, env, fetchImpl, log: quiet })) === "NOT_DUE", "not twice the same day");
  ok(sent.length === 1, "one e-mail");
  dr._state.lastSentDate = null;
  ok((await dr.runDailyReport({ supa: fakeSupa(), now, env: { DAILY_REPORT_ENABLED: "true" }, fetchImpl, log: quiet })) === "NO_EMAIL", "no e-mail settings");
  const fb = require(path.join(root, "server/lib/feedback.js"));
  const item = { kind: "IDEA", message: "Fin app", platform: "android" };
  const toOf = (e) => JSON.parse(fb.feedbackEmailRequest(item, e).init.body).to;
  ok(toOf({ ...env, FEEDBACK_EMAIL: "support@example.test" })[0] === "support@example.test", "feedback to its own inbox");
  ok(toOf(env)[0] === "admin@example.test", "feedback falls back to the admin address");
  const index = require("fs").readFileSync(path.join(root, "server/index.js"), "utf8");
  ok(/scheduleDailyReport\(\{ supa: supaAdmin \}\)/.test(index), "scheduled at boot");
  console.log(`OK: T1.9CN morning report ${n} checks`);
})().catch((e) => { console.error(e); process.exit(1); });
