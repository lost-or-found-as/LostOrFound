// scripts/test-t1-9gl.js
// T1.9GL: privacy policy v12 (28 December 2026) covers the description an owner writes when
// claiming a find (T1.9GJ/GK): what it is, who sees it, and how long it is kept.
//   node .\scripts\test-t1-9gl.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const no = read("server/legal/privacy.no.html");
ok(/Sist oppdatert 2[89]\. desember 2026/.test(no), "no: date (T1.9GU: 29 December)");
ok(no.includes("<tr><td>Beskrivelse ved krav på et funn:"), "no: data row");
ok(no.includes("Før chatten åpnes for et funn, ser finneren beskrivelsen eieren skriver."), "no: who sees it");
ok(no.includes("<li>Beskrivelser ved krav på et funn slettes sammen med treffet, eller når kontoen slettes.</li>"), "no: retention");
const en = read("server/legal/privacy.en.html");
ok(/Last updated 2[89] December 2026/.test(en), "en: date (T1.9GU: 29 December)");
ok(en.includes("<tr><td>Description when claiming a find:"), "en: data row");
ok(en.includes("Before the chat opens for a found item, the finder sees the description the owner writes."), "en: who sees it");
ok(en.includes("<li>Descriptions when claiming a find are deleted with the match, or when the account is deleted.</li>"), "en: retention");
console.log(`T1.9GL OK (${n} checks)`);
