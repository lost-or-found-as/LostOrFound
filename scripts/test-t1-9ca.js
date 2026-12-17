// scripts/test-t1-9ca.js
// T1.9CA: map picker after testing build 15. My location puts a place where you are when Sted is
// open (so Save works at once), a bin on each area, no 100 m choice, "Legg til tegnet område" in
// the panel and "Lagre og gå tilbake" in logo blue, and an unfinished but whole drawing is added
// on save.
//   node .\scripts\test-t1-9ca.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const map = read("app/(report)/map.tsx");
ok(/const placeOpen = selectedArea \? selectedArea\.kind === "CIRCLE" : mode === "CIRCLE";\s*if \(isFound \|\| placeOpen\) placePoint\(point\);/.test(map), "my location places a pin with Sted open");
// T1.9FC: search areas now use the radius stepper (100 m to 10 km, by the owner's choice); the
// area-alert route sizes are unchanged.
ok(/<RadiusStepper\s+value=/.test(map) && /ALERT_ROUTE_METRIC = \[250, 500, 1000, 2000\]/.test(read("src/lib/alertRadius.ts")), "radius stepper; alert routes unchanged");
ok(/onPress=\{\(\) => deleteArea\(area\.id\)\}/.test(map) && /name="trash-outline"/.test(map), "a bin on each area");
ok(!/selectedBar|deleteSelected|styles\.deleteButton/.test(map), "the big delete box is gone");
ok(/label=\{t\("report\.map\.saveAndBack"\)\} variant="brand"/.test(map) && /saveButton: \{ flex: 1\.4 \}/.test(map), "save is the main, wider button");
ok(/list = \[\.\.\.areas, \{ id: uid\(\), kind: mode/.test(map) && /setField\("searchAreas" as any, list\)/.test(map), "a whole drawing is added on save");
ok(/brand: \{ bg: theme\.colors\.brand/.test(read("src/ui/kit/Button.tsx")), "brand button");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
ok(/"report\.map\.saveAndBack": "Lagre og gå tilbake"/.test(no) && /"report\.map\.saveAndBack":/.test(en), "save text in both languages");
ok(/"report\.map\.save\.drawn\.area": "Legg til tegnet område"/.test(no) && /"report\.map\.save\.drawn\.area": "Add drawn area"/.test(en), "add drawn area");

console.log(`OK: T1.9CA ${n} checks`);
