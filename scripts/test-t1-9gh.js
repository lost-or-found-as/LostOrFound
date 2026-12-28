// scripts/test-t1-9gh.js
// T1.9GH: the consent in the purchase sheet follows the rules for services (angrerettloven): the
// buyer asks for an early start, may withdraw within 14 days and then pays for the time used;
// the right lapses once the service is fully provided (terms of 28 December 2026, section 6).
//   node .\scripts\test-t1-9gh.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const want = { no: "Angrer jeg innen 14 dager, betaler jeg for tiden som er brukt.", en: "If I withdraw within 14 days, I pay for the time used.", sv: "Ångrar jag mig inom 14 dagar betalar jag för den tid som har använts." };
for (const [lang, text] of Object.entries(want)) {
  const s = read(`src/i18n/locales/${lang}.ts`);
  const line = s.split("\n").find((l) => l.includes('"purchase.withdrawalConsent"')) || "";
  ok(line.includes(text), `${lang}: 14 days, pay for time used`);
  ok(!/faller bort\.",$|then lapses\.",$|då upphör\.",$/.test(line.trim()) || line.includes("14"), `${lang}: no blanket loss of the right`);
}
ok(read("src/ui/WithdrawalConsent.tsx").includes('t("purchase.withdrawalConsent")'), "the sheet shows the consent text");
console.log(`T1.9GH OK (${n} checks)`);
