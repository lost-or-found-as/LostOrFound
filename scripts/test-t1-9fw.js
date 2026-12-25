// scripts/test-t1-9fw.js
// T1.9FW: the map picker opens at the phone's position when no place is chosen yet (tester 25.12:
// the preview showed the right place, but the picker jumped to Oslo).
//   node .\scripts\test-t1-9fw.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const reg = read("app/(report)/register.tsx");
ok(/const start = !confirmed && here \? \{ startLat: String\(here\.latitude\), startLng: String\(here\.longitude\) \} : \{\};/.test(reg), "register passes the phone position while no place is chosen");
ok(/params: \{ reportType: type, \.\.\.start \}/.test(reg), "start goes to the picker");

const map = read("app/(report)/map.tsx");
ok(/const phoneStart = parseStart\(params\.startLat, params\.startLng\);/.test(map), "picker reads the start");
ok((map.match(/phoneStart\?\.latitude \?\? fallbackCenter\(\)\.latitude/g) || []).length === 2, "found pin and map centre use it before the default");
ok(/useState\(!!phoneStart\)/.test(map), "blue dot shown when the position is known");

// parseStart, with the TypeScript types removed.
const src = read("src/lib/mapStart.ts")
  .replace(/export function parseStart\(lat\?: string, lng\?: string\): \{ latitude: number; longitude: number \} \| null/, "function parseStart(lat, lng)");
const parseStart = new Function(`${src}; return parseStart;`)();
ok(JSON.stringify(parseStart("59.1", "10.2")) === '{"latitude":59.1,"longitude":10.2}', "valid point");
ok(parseStart(undefined, undefined) === null && parseStart("", "") === null, "missing");
ok(parseStart("abc", "10") === null && parseStart("95", "10") === null, "not a coordinate");
console.log(`T1.9FW OK (${n} checks)`);
