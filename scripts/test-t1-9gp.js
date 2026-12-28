// scripts/test-t1-9gp.js
// T1.9GP: an account turned down («Stemmer ikke») in 3 different chats within 30 days alerts the
// admins; FAQ on held photos and on the control question.
//   node .\scripts\test-t1-9gp.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const trust = require("../server/lib/trust");
ok(trust.REJECTION_THRESHOLD === 3 && trust.REJECTION_WINDOW_DAYS === 30, "3 in 30 days");
const now = Date.parse("2026-12-28T22:00:00Z");
const day = 24 * 60 * 60 * 1000;
const at = (d) => new Date(now - d * day).toISOString();
ok(trust.distinctRejectedChats([
  { context_type: "MATCH", context_id: "a", rejected_at: at(1) },
  { context_type: "MATCH", context_id: "a", rejected_at: at(2) },
  { context_type: "MATCH", context_id: "b", rejected_at: at(3) },
  { context_type: "OBSERVATION", context_id: "a", rejected_at: at(4) },
  { context_type: "MATCH", context_id: "c", rejected_at: at(31) },
  { context_type: "MATCH", context_id: "d", rejected_at: null },
], now) === 3, "distinct chats inside the window");

const route = read("server/routes/trust.js");
ok(route.includes('if (verdict.status !== "CONFIRMED" && !q.rejected_at) void noteRejection(q)'), "every «Stemmer ikke», once per question");
ok(route.includes('.update({ rejected_at: now.toISOString() }).eq("id", q.id).is("rejected_at", null)'), "first time kept");
ok(route.includes("const firstInChat = !rows.some((r) => r.id !== q.id && r.context_type === q.context_type && r.context_id === q.context_id);"), "one chat alerts once");
ok(route.includes('type: "TRUST_REJECTION_PATTERN", key: "push.trustRejectionPattern"'), "admin alert");
ok(read("server/lib/pushPolicy.js").includes('TRUST_REJECTION_PATTERN: ["account", "ALWAYS"]'), "push policy");
for (const l of ["no", "en", "sv", "de"]) {
  const loc = JSON.parse(read(`server/locales/${l}.json`));
  ok(loc["push.trustRejectionPattern.title"] && loc["push.trustRejectionPattern.body"].includes("{{count}}"), `${l}: alert text`);
}
const mig = read("supabase/migrations/20261228230000_t1_9gp_trust_rejections.sql");
ok(mig.includes("add column if not exists rejected_at timestamptz") && mig.includes("create index if not exists control_questions_owner_rejected"), "repeatable migration");

const faq = read("app/faq.tsx");
ok(faq.includes('{ id: "held", q: "faq.found.held.q", a: "faq.found.held.a" }') && faq.includes('{ id: "owner", q: "faq.matches.owner.q", a: "faq.matches.owner.a" }'), "FAQ entries");
for (const l of ["no", "en", "sv"]) {
  const loc = read(`src/i18n/locales/${l}.ts`);
  for (const k of ["faq.found.held.q", "faq.found.held.a", "faq.matches.owner.q", "faq.matches.owner.a"]) ok(loc.includes(`  "${k}": "`), `${l}: ${k}`);
}
const no = read("src/i18n/locales/no.ts");
ok(no.includes("Ta gjerne et nytt bilde av bare tingen.") && !/faq\.found\.held\.a.*skriv til oss/i.test(no), "no: new photo, not «write to us»");
console.log(`T1.9GP OK (${n} checks)`);
