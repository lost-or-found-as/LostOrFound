// scripts/test-t1-9db.js
// T1.9DB: without the phone's position, maps start in the capital of the phone's country
// (København for Denmark, Stockholm for Sweden), Oslo when the country is unknown.
// T1.9DC: the lock-screen Live Activity in our colours (white card, logo blue; no red).
//   node .\scripts\test-t1-9db.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const lib = requireTs(path.join(root, "src/lib/fallbackCenter.ts"), { "expo-localization": { getLocales: () => [{ regionCode: "DK" }] } });
ok(Math.abs(lib.centerForRegion("dk").latitude - 55.6761) < 0.01, "Denmark: København");
ok(Math.abs(lib.centerForRegion("SE").longitude - 18.0686) < 0.01, "Sweden: Stockholm");
ok(Math.abs(lib.centerForRegion("XX").latitude - 59.9139) < 0.01 && Math.abs(lib.centerForRegion(null).latitude - 59.9139) < 0.01, "unknown: Oslo");

for (const f of ["src/contexts/ReportDraftContext.tsx", "app/(report)/map.tsx", "app/observation-create.tsx", "app/sighting-add.tsx", "app/alert-areas.tsx"]) {
  const src = read(f);
  ok(/fallbackCenter/.test(src) && !/59\.91(39)?\b/.test(src), `${f}: no fixed Oslo start`);
}

const la = read("src/lib/liveActivity.tsx");
const start = la.indexOf('"widget";');
const body = la.slice(start, la.indexOf("\n};\n", start));
ok(/activityBackgroundTint\("#FFFFFF"\)/.test(body), "white card on the lock screen");
ok(/const brand = "#3150CD"/.test(body) && /background\(brand\)/.test(body), "logo blue tile and badge");
ok(!/#B91C1C|#F87171/.test(body), "no red left");
console.log(`T1.9DB/DC OK (${n} checks)`);
