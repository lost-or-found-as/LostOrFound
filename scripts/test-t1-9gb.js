// scripts/test-t1-9gb.js
// T1.9GB: the colour help text says up to two colours can be chosen.
//   node .\scripts\test-t1-9gb.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const want = {
  en: '"register.details.colorHelp": "Choose up to two colours. ',
  no: '"register.details.colorHelp": "Velg opptil to farger. ',
  sv: '"register.details.colorHelp": "V\u00e4lj upp till tv\u00e5 f\u00e4rger. ',
};
for (const [lang, text] of Object.entries(want)) ok(read(`src/i18n/locales/${lang}.ts`).includes(text), `${lang} text`);
const sw = read("src/ui/colorSwatches.ts");
ok(sw.includes("return { color: main, colorSecondary: tapped };"), "a third tap replaces the secondary colour");
ok(read("app/(report)/register.tsx").includes('t("register.details.colorHelp")'), "help text shown");
console.log(`T1.9GB OK (${n} checks)`);
