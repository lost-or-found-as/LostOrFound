// scripts/test-t1-9fd.js
// T1.9FD: a route's width is 25 m to 2 km each side (quick 50 / 100 / 250 m, a new route starts at
// 100 m), and «Varsle meg der jeg er» uses the stepper from 500 m to 10 km (app, server and the two
// database functions).
//   node .\scripts\test-t1-9fd.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const js = ts.transpileModule(read("src/lib/radiusSteps.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { stepRadius, ROUTE_SCALE, CURRENT_LOCATION_SCALE, CIRCLE_SCALE } = mod.exports;
const walk = (scale) => { const out = []; for (let v = scale.min; v < scale.max; ) { v = stepRadius(v, 1, scale); out.push(v); } return out.join(","); };
ok(walk(ROUTE_SCALE) === "50,75,100,150,200,250,300,350,400,450,500,600,700,800,900,1000,1250,1500,1750,2000", "route steps 25 m to 2 km");
ok(ROUTE_SCALE.quick.join(",") === "50,100,250", "route quick picks");
ok(stepRadius(500, -1, CURRENT_LOCATION_SCALE) === 500 && stepRadius(1000, -1, CURRENT_LOCATION_SCALE) === 900, "where I am from 500 m");
ok(stepRadius(1000, -1, CIRCLE_SCALE) === 900, "place scale unchanged");

const map = read("app/(report)/map.tsx");
ok(/scale=\{routeOpen \? ROUTE_SCALE : CIRCLE_SCALE\}/.test(map) && /hintKey=\{routeOpen \? "radius\.routeHint" : "radius\.hint"\}/.test(map), "route uses its own scale and hint");
ok(/if \(!isAlert && next === "ROUTE"\) setRadius\(ROUTE_START_WIDTH\);/.test(map), "a new route starts narrow");
const areas = read("app/alert-areas.tsx");
ok(/<RadiusStepper value=\{radius\} onChange=\{setRadius\} scale=\{CURRENT_LOCATION_SCALE\} hintKey=\{null\} \/>/.test(areas) && !/CURRENT_LOCATION_RADII/.test(areas), "where I am uses the stepper");
const server = read("server/routes/alertAreas.js");
ok(/CURRENT_RADIUS_M = Object\.freeze\(\{ min: 500, max: 10000 \}\)/.test(server) && /!validCurrentRadius\(radiusM\)/.test(server) && !/CURRENT_LOCATION_RADII/.test(server), "server range for where I am");
const sql = read("supabase/migrations/20261217220000_t1_9fd_current_location_radius_range.sql");
ok((sql.match(/p_radius_m < 500 or p_radius_m > 10000/g) || []).length === 2 && !/1000,3000,5000,10000/.test(sql), "both functions take the range");
ok(/upsert_current_location_watch_area_v2/.test(sql), "v2 replaced");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"]) ok(/"radius\.routeHint":/.test(read(f)), `route hint in ${f}`);

console.log(`OK: T1.9FD ${n} checks`);
