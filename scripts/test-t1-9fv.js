// scripts/test-t1-9fv.js
// T1.9FV: privacy policy v11 names Anthropic and Resend, the business portal, feedback and the
// automatic checks, in both languages, with the same numbered sections.
//   node .\scripts\test-t1-9fv.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const no = read("server/legal/privacy.no.html");
const en = read("server/legal/privacy.en.html");
for (const [name, s] of [["no", no], ["en", en]]) {
  ok(s.includes("<tr><td>Anthropic</td>"), `${name}: Anthropic is a processor`);
  ok(s.includes("<tr><td>Resend</td>"), `${name}: Resend is a processor`);
  // T1.9GL: v12 (28 December 2026) keeps everything v11 added.
  // T1.9GU: v13 (29 December 2026) adds the pet photo comparison.
  ok(/(2[789]|30)\. desember 2026|(2[789]|30) December 2026/.test(s), `${name}: dated 27-30 December 2026`);
  const heads = [...s.matchAll(/<h2>(\d+)\. /g)].map((m) => Number(m[1]));
  ok(heads.join(",") === "1,2,3,4,5,6,7,8,9,10,11", `${name}: sections 1-11 in order`);
}
ok(no.includes("Bedriftskonto:") && en.includes("Business account:"), "business portal data listed");
ok(no.includes("Tilbakemeldinger:") && en.includes("Feedback:"), "feedback listed");
ok(no.includes("holdes tilbake og vises bare for deg") && en.includes("is held back and shown only to you"), "held photos explained");
console.log(`T1.9FV OK (${n} checks)`);
