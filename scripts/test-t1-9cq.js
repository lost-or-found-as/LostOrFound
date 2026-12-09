// scripts/test-t1-9cq.js
// T1.9CQ: photos picked in the registration are kept in the draft, so leaving the form and coming
// back keeps them (a tester lost the photo that way). Missing temporary files are dropped.
//   node .\scripts\test-t1-9cq.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const ctx = read("src/contexts/ReportDraftContext.tsx");
const form = read("app/(report)/register.tsx");
ok(/images\?: string\[\];/.test(ctx) && /searchAreas: \[\],\s*images: \[\],/.test(ctx), "draft has images, empty by default");
ok(/new File\(uri\)\.exists/.test(ctx), "missing files dropped on restore");
ok(/const images = draft\.images \?\? \[\];/.test(form) && /setField\("images", next\)/.test(form), "form keeps photos in the draft");
ok(!/useState<string\[\]>\(\[\]\);\s*\n\s*const \[picker/.test(form) && !/const \[images, setImages\] = useState/.test(form), "no local photo state");
ok(/runPhotoAnalysis\(draft\.images \?\? \[\], false\)/.test(form), "suggestion shown again when coming back");
console.log(`OK: T1.9CQ photos kept in the draft ${n} checks`);
