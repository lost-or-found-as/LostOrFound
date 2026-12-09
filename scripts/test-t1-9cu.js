// scripts/test-t1-9cu.js
// T1.9CU: a lost pet goes on the lock screen by itself right after it is reported. Only pets;
// a switch at the top of the case turns it off, and the app puts it back after iOS removes it.
//   node .\scripts\test-t1-9cu.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// Server: only a lost pet can be followed.
const live = require(path.join(root, "server/lib/liveActivities.js"));
const cat = { type: "LOST", status: "ACTIVE", category: "PETS", subcategory_key: "CAT" };
ok(live.isFollowable(cat), "a lost cat is followed");
ok(!live.isFollowable({ ...cat, category: "PERSONAL", subcategory_key: "WALLET" }), "a lost wallet is not");
ok(!live.isFollowable({ ...cat, type: "FOUND" }), "a found pet is not");

// App: auto start, wanted list, restart after iOS removes it.
const la = read("src/lib/liveActivity.tsx");
ok(/export async function autoStartCaseActivity/.test(la), "auto start exported");
ok(/WANT_KEY = "lof\.liveActivities\.want\.v1"/.test(la), "wanted cases remembered");
ok(/await setWanted\(reportId, false\);\s*if \(!activity\) return;/.test(la), "turning it off forgets the case");
ok(/CASE_NOT_FOLLOWABLE" \|\| code === "REPORT_NOT_FOUND"\) await setWanted\(reportId, false\)/.test(la), "a closed case is not started again");
ok(/starting\.get\(reportId\)/.test(la), "one activity even when asked twice");

const card = read("src/ui/LiveActivityCard.tsx");
ok(/<Switch/.test(card) && /accessibilityLabel=\{t\("liveActivity\.title"\)\}/.test(card), "a labelled switch");
ok(/autoStart && \(await autoStartCaseActivity/.test(card), "starts by itself when asked");

const detail = read("app/report-details/[id].tsx");
ok(/lost && animal && !closed && !expired && \(\s*<LiveActivityCard reportId=\{String\(r\.id\)\} autoStart=\{justCreated\}/.test(detail), "only lost pets, auto on a new case");
ok(detail.indexOf("<LiveActivityCard") < detail.indexOf("{/* Neste steg */}"), "near the top of the case");
ok(/liveAuto && \(\s*<InlineNotice[\s\S]{0,120}liveActivity\.autoTitle/.test(detail), "the receipt says it is on");

// Locales: no/en parity, old button texts gone.
for (const k of ["liveActivity.title", "liveActivity.body", "liveActivity.autoTitle", "liveActivity.autoOn"]) {
  ok(read("src/i18n/locales/no.ts").includes(`"${k}":`) && read("src/i18n/locales/en.ts").includes(`"${k}":`), `${k} in no/en`);
}
ok(!/"liveActivity\.(start|stop|bodyOn)"/.test(read("src/i18n/locales/no.ts") + read("src/i18n/locales/en.ts")), "old texts removed");

console.log(`T1.9CU OK (${n} checks)`);
