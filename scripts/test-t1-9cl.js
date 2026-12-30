// scripts/test-t1-9cl.js
// T1.9CL: camera first (sketch "Kamera foerst"): a new found registration opens on the photo step,
// the photo goes to the existing analysis, and a found item photographed now gets the phone's place.
// Lost registrations open the form directly.
//   node .\scripts\test-t1-9cl.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const start = read("src/ui/PhotoStart.tsx");
const form = read("app/(report)/register.tsx");
const keys = (p) => new Set([...read(p).matchAll(/^\s*"([^"]+)"\s*:/gm)].map((m) => m[1]));
const no = keys("src/i18n/locales/no.ts");
const en = keys("src/i18n/locales/en.ts");

ok(/export function PhotoStart/.test(start), "photo step component");
ok(/onCamera/.test(start) && /onAlbum/.test(start) && /onSkip/.test(start), "camera, album and skip");
ok(/useState\(!isEdit\)/.test(form), "photo step only for new registrations");
ok(/if \(photoStart && !isEdit && \(params\.type \?\? type\) === "FOUND"\)/.test(form) && /<PhotoStart/.test(form), "found form shows the photo step first, lost does not");
// T1.9CQ: a draft with photos skips it too.
ok(/!draftLoading && \(draft\.subcategoryKey \|\| \(draft\.images \?\? \[\]\)\.length\)\) setPhotoStart\(false\)/.test(form), "restored draft skips the step");
ok(/const addImage = \(uri: string\)/.test(form) && /addImage\(uri\);\n\s*setPhotoStart\(false\)/.test(form), "photo goes to the existing analysis");
ok(/runPhotoAnalysis\(next/.test(form), "analysis reused");
ok(/camera && type === "FOUND" && !confirmed\) void placeFromHere\(\)/.test(form), "place from the phone only for a found item photographed now");
ok(/radiusMeters: 10, confirmed: true/.test(form), "found place like the map screen");
ok(/autoPlaceRun\.current\+\+;\n(?:\s*\/\/[^\n]*\n|\s*const start = [^\n]*\n)*\s*router\.push\(\{ pathname: "\/\(report\)\/map"/.test(form), "map choice wins over a late position");
ok(/placeFromPhoto === `\$\{lat\},\$\{lng\}`/.test(form), "note hides when the place moves");
for (const k of [
  "photoStart.found.title", "photoStart.found.body", "photoStart.found.camera", "photoStart.found.album", "photoStart.found.skip",
  "photoStart.step.one", "photoStart.step.two", "photoStart.step.three", "photoStart.tip", "register.where.fromHere",
]) ok(no.has(k) && en.has(k), `locale key ${k}`);
ok(!no.has("photoStart.lost.title") && !/photoStart\.lost/.test(start), "no lost photo step");
ok(![...start.matchAll(/\bt\("([^"]+)"/g)].some((m) => !en.has(m[1])), "all photo step keys exist");
ok(!start.split(/\r?\n/).some((l) => /\/\/|\/\*/.test(l) && /[æøåÆØÅ]/.test(l)), "English comments");

console.log(`OK: T1.9CL camera first checks passed (${n}).`);
