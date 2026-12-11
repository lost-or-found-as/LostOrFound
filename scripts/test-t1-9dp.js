// scripts/test-t1-9dp.js
// T1.9DP: registration drop-off counts: day, flow and step only, shown in the daily report.
//   node .\scripts\test-t1-9dp.js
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

const mig = read("supabase/migrations/20261211110000_t1_9dp_funnel_daily.sql");
ok(/create table if not exists public\.funnel_daily/.test(mig) && /primary key \(day, flow, step\)/.test(mig), "counts per day, flow and step");
ok(!/user_id|device|ip_|report_id/.test(mig.replace(/^--.*$/gm, "")), "nothing about the person");
ok(/revoke all on table public\.funnel_daily from anon, authenticated/.test(mig) && /revoke execute on function public\.bump_funnel\(text, text\) from public, anon, authenticated/.test(mig), "server only");
ok(/p_flow not in \('register_lost', 'register_found'\)/.test(mig) && /p_step not in \('open', 'what', 'where', 'submit', 'missing', 'done', 'fail'\)/.test(mig), "known values only in the database too");

const fn = require(path.join(root, "server/lib/funnel.js"));
eq(fn.validEvent({ flow: "register_lost", step: "open" }), { flow: "register_lost", step: "open" }, "valid event");
eq(fn.validEvent({ flow: "register_lost", step: "x" }), null, "unknown step");
eq(fn.validEvent({ flow: "chat", step: "open" }), null, "unknown flow");
eq(fn.validEvent(null), null, "no body");

const route = read("server/routes/metrics.js");
ok(/router\.post\("\/funnel"/.test(route) && /status\(204\)/.test(route) && /FUNNEL_EVENT_INVALID/.test(route), "route");
ok(/app\.use\("\/metrics", require\("\.\/routes\/metrics"\)\)/.test(read("server/index.js")), "mounted");

const dr = require(path.join(root, "server/lib/dailyReport.js"));
const lines = dr.funnelLines({ register_lost: { open: 12, what: 9, where: 7, submit: 6, done: 5, missing: 2, fail: 1 } }, "no");
ok(lines.length === 3 && /12/.test(lines[2]) && /5/.test(lines[2]), "report line");
eq(dr.funnelLines({}, "no"), [], "nothing when empty");

const lib = read("src/lib/funnel.ts");
ok(/body: JSON\.stringify\(\{ flow, step \}\)/.test(lib) && !/Authorization/.test(lib), "app sends the step only, no sign-in");
ok(/if \(sent\.current\.has\(key\)\) return/.test(lib), "once per visit");
const reg = read("app/(report)/register.tsx");
ok(/useFunnel\(funnelFlow, !isEdit && !draftLoading\)/.test(reg), "new cases only");
for (const s of ["open", "what", "where", "submit", "missing", "done", "fail"]) ok(reg.includes(`funnelStep("${s}")`), `step ${s}`);
ok(reg.indexOf('funnelStep("done")') < reg.indexOf('pathname: "/found-receipt"'), "guests count as done too");
for (const l of ["no", "en"]) {
  const j = JSON.parse(read(`server/locales/${l}.json`));
  ok(!!j["email.dailyReport.funnelTitle"] && !!j["email.dailyReport.funnel.register_lost"] && !!j["email.dailyReport.funnel.register_found"], `${l} report texts`);
}

console.log(`OK: T1.9DP registration drop-off ${n} checks`);
