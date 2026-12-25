// scripts/test-t1-9ga.js
// T1.9GA: a fourth quick action opens the camera at once for a found item.
//   node .\scripts\test-t1-9ga.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const qa = read("src/lib/quickActions.ts");
ok(qa.includes('{ id: "foundCamera", title: "quickActions.foundCamera", href: "/(report)/register?type=FOUND&camera=1", ios: "symbol:camera" }'), "fourth item");
ok((qa.match(/\{ id: "/g) || []).length === 4, "four items (iOS shows up to four)");
const reg = read("app/(report)/register.tsx");
ok(/camera\?: string \}>\(\);/.test(reg), "camera param read");
ok(/if \(cameraOpenedRef\.current \|\| params\.camera !== "1" \|\| draftLoading \|\| isEdit \|\| !photoStart\) return;/.test(reg), "once, only on the photo start");
ok(/if \(\(params\.type \?\? type\) !== "FOUND"\) return;/.test(reg), "found only");
ok(/void startWithPhoto\(true\);/.test(reg), "opens the camera");
for (const lang of ["en", "no", "sv"]) ok(read(`src/i18n/locales/${lang}.ts`).includes('"quickActions.foundCamera":'), `${lang} text`);
console.log(`T1.9GA OK (${n} checks)`);
