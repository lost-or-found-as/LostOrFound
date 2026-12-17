// scripts/test-t1-9fc.js
// T1.9FC: one radius stepper (quick 500 m / 1 km / 3 km, − / + from 100 m to 10 km) in the new
// alert-area editor and in the search areas of a lost case; the editor gets a clear search field and
// numbered steps with the name last; the server and table accept any whole radius 100–10 000 m for
// saved areas; case details show only the buttons that work now (edit, extend, solved) at the bottom.
//   node .\scripts\test-t1-9fc.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// Step grid
const js = ts.transpileModule(read("src/lib/radiusSteps.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { stepRadius, clampRadius, RADIUS_QUICK_M } = mod.exports;
const ups = [];
for (let v = 100; v < 10000; ) { v = stepRadius(v, 1); ups.push(v); }
ok(ups.join(",") === "200,300,400,500,600,700,800,900,1000,1250,1500,1750,2000,2250,2500,2750,3000,3500,4000,4500,5000,6000,7000,8000,9000,10000", "steps up");
ok(stepRadius(1000, -1) === 900 && stepRadius(3000, -1) === 2750 && stepRadius(5000, -1) === 4500, "steps down at the edges");
ok(stepRadius(250, 1) === 300 && stepRadius(250, -1) === 200, "an old 250 m snaps to the grid");
ok(stepRadius(100, -1) === 100 && stepRadius(10000, 1) === 10000 && clampRadius(50) === 100, "limits");
ok(RADIUS_QUICK_M.join(",") === "500,1000,3000", "quick picks");

// Screens
const stepper = read("src/ui/RadiusStepper.tsx");
ok(/accessibilityRole="adjustable"/.test(stepper) && /hintKey = "radius\.hint"/.test(stepper), "stepper is adjustable and has the hint");
const areas = read("app/alert-areas.tsx");
ok(/<RadiusStepper value=\{areaRadius\} onChange=\{setAreaRadius\} \/>/.test(areas), "alert-area editor uses the stepper");
const iWhere = areas.indexOf('t("alertAreas.step.where")');
const iSize = areas.indexOf('t("alertAreas.step.size")');
const iCat = areas.indexOf('t("alertAreas.step.categories")');
const iName = areas.indexOf('t("alertAreas.step.name")');
ok(iWhere > 0 && iWhere < iSize && iSize < iCat && iCat < iName, "steps in order, name last");
ok(/<Ionicons name="search" size=\{20\} color="#334155" style=\{s\.searchIcon\} \/>/.test(areas) && /elevation: 6/.test(areas), "clear search field");
const map = read("app/(report)/map.tsx");
ok(/!isAlert \? \(\s*<RadiusStepper/.test(map) && /ALERT_CIRCLE_OPTIONS/.test(map), "lost case uses the stepper, alerts keep priced sizes");

// Server and table
const server = read("server/routes/alertAreas.js");
ok(/SAVED_RADIUS_M = Object\.freeze\(\{ min: 100, max: 10000 \}\)/.test(server) && (server.match(/!validSavedRadius\(radiusM\)/g) || []).length === 2, "server range");
ok(!/RADII\.has\(radiusM\)/.test(server.replace(/CURRENT_LOCATION_RADII\.has/g, "")), "no fixed set for saved areas");
const sql = read("supabase/migrations/20261217200000_t1_9fc_saved_area_radius_range.sql");
ok(/drop constraint if exists notification_watch_areas_radius_m_check/.test(sql) && /radius_m between 100 and 10000/.test(sql), "repeatable migration");

// Case details
const detail = read("app/report-details/[id].tsx");
ok(/const barActions/.test(detail) && /barActions\.length > 0 &&/.test(detail), "bar only with usable buttons");
ok(!/caseDetail\.menuHint/.test(detail), "hint about the menu removed");
ok(/item\.key === "close"/.test(detail) && /item\.key === "reactivate"/.test(detail), "buttons follow the menu rules");

// Texts
const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
for (const k of ["radius.smaller", "radius.larger", "radius.value", "radius.hint", "alertAreas.step.where", "alertAreas.step.size", "alertAreas.step.draw", "alertAreas.step.categories", "alertAreas.step.name", "caseDetail.action.edit", "caseDetail.action.extend", "caseDetail.action.solved", "caseDetail.action.handedOver"]) {
  ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `text ${k}`);
}
ok(/"alertAreas\.namePlaceholder": "f\.eks\. Hjemme, Hytta, Jobben"/.test(no), "name example");

console.log(`OK: T1.9FC ${n} checks`);
