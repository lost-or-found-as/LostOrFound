// scripts/test-t1-9dl.js
// T1.9DL: weekly status for case owners: counted views, link opens and nearby reach, a Sunday
// push for open lost cases, and «Siste 7 dager» on the owner's case.
//   node .\scripts\test-t1-9dl.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || "test";

const mig = read("supabase/migrations/20261211100000_t1_9dl_case_stats.sql");
ok(/create table if not exists public\.report_daily_stats/.test(mig) && /on delete cascade/.test(mig), "table, removed with the case");
ok(/enable row level security/.test(mig) && /revoke all on table public\.report_daily_stats from anon, authenticated/.test(mig), "server only");
ok(/create or replace function public\.bump_report_stat\(p_report_id uuid, p_kind text\)/.test(mig) && /set search_path = public/.test(mig), "bump function");
ok(/revoke execute on function public\.bump_report_stat\(uuid, text\) from public, anon, authenticated/.test(mig), "bump not callable from the app");
ok(!/user_id|viewer|ip/.test(mig.replace(/^--.*$/gm, "")), "no viewer stored");

const cs = require(path.join(root, "server/lib/caseStats.js"));
ok(cs.isBot("facebookexternalhit/1.1") && cs.isBot("WhatsApp/2.23") && cs.isBot("") && !cs.isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1"), "bots and previews left out");
ok(!/\d+\.\d+\.\d+\.\d+/.test(cs.visitorKey("10.0.0.1", "ua")) && cs.visitorKey("10.0.0.1", "ua") === cs.visitorKey("10.0.0.1", "ua"), "visitor is a hash, stable");
const t0 = Date.parse("2026-12-13T12:00:00Z");
ok(cs.firstToday("r1", "u:a", t0) === true && cs.firstToday("r1", "u:a", t0 + 3600e3) === false && cs.firstToday("r1", "u:b", t0) === true, "once per viewer per day");
ok(cs.firstToday("r1", "u:a", t0 + 24 * 3600e3) === true, "again the next day");

// Sunday 13 Dec 2026. T1.9DR: Sunday 18–22 in the owner's own time zone.
ok(cs.weeklyDue(Date.parse("2026-12-13T17:05:00Z"), "Europe/Oslo") === true, "Sunday 18:05 in Oslo is due");
ok(cs.weeklyDue(Date.parse("2026-12-13T16:55:00Z"), "Europe/Oslo") === false, "17:55 is too early");
ok(cs.weeklyDue(Date.parse("2026-12-13T21:05:00Z"), "Europe/Oslo") === false, "22:05 is quiet hours");
ok(cs.weeklyDue(Date.parse("2026-12-13T17:05:00Z"), "America/New_York") === false, "12:05 in New York is too early");
ok(cs.weeklyDue(Date.parse("2026-12-13T23:30:00Z"), "America/New_York") === true, "18:30 in New York is due");
ok(cs.weeklyDue(Date.parse("2026-12-13T09:30:00Z"), "Asia/Tokyo") === true, "18:30 in Tokyo is due");
ok(cs.weeklyDue(Date.parse("2026-12-13T17:05:00Z"), "Not/AZone") === true, "unknown zone falls back to Oslo");
ok(cs.weeklyDue(Date.parse("2026-12-14T17:05:00Z"), "Europe/Oslo") === false, "not Monday");
ok(cs.weeklyWindowOpen(Date.parse("2026-12-13T05:00:00Z")) && cs.weeklyWindowOpen(Date.parse("2026-12-14T09:00:00Z")) && !cs.weeklyWindowOpen(Date.parse("2026-12-12T20:00:00Z")), "window covers every time zone");

const now = Date.parse("2026-12-13T17:05:00Z");
const s = (v, l, nb, tv = v, tl = l, tn = nb) => ({ views: v, linkOpens: l, nearby: nb, total: { views: tv, linkOpens: tl, nearby: tn } });
eq(cs.weeklyKind(s(0, 0, 0), { visible_until: "2026-12-30T00:00:00Z" }, now), null, "nothing: no push");
eq(cs.weeklyKind(s(3, 0, 0), { visible_until: "2026-12-30T00:00:00Z" }, now), "WEEK", "some views");
eq(cs.weeklyKind(s(0, 0, 0, 40, 2, 0), { visible_until: "2026-12-15T00:00:00Z" }, now), "EXPIRING", "expiring soon with earlier views");
eq(cs.weeklyKind(s(0, 0, 0, 0, 0, 0), { visible_until: "2026-12-15T00:00:00Z" }, now), null, "never seen: no expiry push from us");
const tx = cs.weeklyTexts("WEEK", s(43, 2, 118), { category: "BAGS", subcategory_key: "WALLET", color: "black" }, now);
ok(/163/.test(tx.bodies.no) && /163/.test(tx.bodies.en) && tx.titles.no.length > 5, "texts with the sum");
const tx2 = cs.weeklyTexts("EXPIRING", s(0, 0, 0, 120, 0, 0), { visible_until: "2026-12-15T12:00:00Z" }, now);
ok(/120/.test(tx2.bodies.no) && /2/.test(tx2.titles.no), "expiry text with days and total");

const src = read("server/lib/caseStats.js");
ok(/\.eq\("type", "LOST"\)/.test(src) && /\.eq\("type", "WEEKLY_STATUS"\)/.test(src) && /RESEND_GAP_MS = 6 \* DAY_MS/.test(src), "lost cases only, once a week");
ok(/type: "WEEKLY_STATUS", entityType: "report"/.test(src), "opens the case");
ok(/WEEKLY_STATUS: \["bonus", "QUIET"\]/.test(read("server/lib/pushPolicy.js")), "tips switch, quiet hours and daily cap");
ok(/scheduleWeeklyStatus\(\{ supa: supaAdmin/.test(read("server/index.js")), "scheduled");
const mr = read("server/routes/matches.js");
ok(/if \(access === "full"\)/.test(mr) && /kind: "view", viewer: `u:\$\{user\.id\}`/.test(mr), "match views count the other party's case");
const sr = read("server/routes/share.js");
ok(/if \(!caseStats\.isBot\(ua\)\)/.test(sr) && /kind: "link_open"/.test(sr), "share page opens, people only");
const rr = read("server/routes/reports.js");
ok(/router\.get\("\/:id\/stats", requireUser/.test(rr) && rr.indexOf('router.get("/:id/stats"') < rr.indexOf('router.get("/:id", requireUser'), "owner route before /:id");
ok(/\.eq\("user_id", req\.user\.id\)/.test(rr.slice(rr.indexOf('router.get("/:id/stats"'), rr.indexOf('router.get("/:id/stats"') + 600)), "owner only");

for (const l of ["no", "en"]) {
  const j = JSON.parse(read(`server/locales/${l}.json`));
  for (const k of ["title", "body", "expiringTitle", "expiringBody", "itemFallback"]) ok(!!j[`push.weeklyStatus.${k}`], `${l} push.weeklyStatus.${k}`);
}

const card = read("src/ui/CaseStatsCard.tsx");
ok(/if \(stats\.views <= 0\) return null/.test(card), "found case: nothing when no one looked");
ok(/weekTotal\(stats\) < LOW_WEEK/.test(card) && /low && onShare/.test(card), "share nudge only when low");
ok(/\{!closed && <CaseStatsCard /.test(read("app/report-details/[id].tsx")), "on open cases");
const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
for (const k of ["title", "views", "nearby", "linkOpens", "note", "lowTitle", "lowBody", "share", "foundViews"]) ok(no.includes(`"caseStats.${k}":`) && en.includes(`"caseStats.${k}":`), `caseStats.${k}`);

console.log(`OK: T1.9DL weekly status ${n} checks`);
