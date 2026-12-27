// scripts/test-t1-9gd.js
// T1.9GD: 1.0.1 has real purchases, so the test-payment wording is gone. A paid area alert and a
// paid historic case name the price on the button; free (pilot) ones keep their old text.
//   node .\scripts\test-t1-9gd.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const screens = ["app/geo-alert-create.tsx", "app/area-visibility-create.tsx", "app/report-details/[id].tsx", "src/ui/LongTermSheet.tsx"];
for (const f of screens) {
  const s = read(f);
  ok(!s.includes("areaAlertCreate.test.mode.no.real.payment"), `${f}: no area-alert test notice`);
  ok(!s.includes("cases.test.payment.notice"), `${f}: no test-payment notice`);
  ok(!s.includes("cases.complete.test.payment"), `${f}: no «Complete test payment» button`);
}
const geo = read("app/geo-alert-create.tsx");
ok(/result\.quote\.pilotFree\s*\?\s*tr\(language, "areaAlertCreate\.activate\.test\.area\.alert"\)\s*:\s*t\("areaAlertCreate\.sendPaid"/.test(geo), "area alert button names the price when paid");
const sheet = read("src/ui/LongTermSheet.tsx");
// T1.9GE: the price on the button is the store's price, with the catalog price as the fallback.
ok(sheet.includes('label={free || !quote ? t("longTerm.confirmFree") : t("longTerm.buy", { price: storePrice?.priceString ?? money(quote.amountOre) })}'), "historic case button names the price when paid");
ok(/\{!free && <WithdrawalConsent/.test(sheet), "consent box only when paid");
ok(read("app/area-visibility-create.tsx").includes('t("areaVisibility.buy", { price })'), "visibility button already names the price");
for (const lang of ["en", "no", "sv"]) {
  const s = read(`src/i18n/locales/${lang}.ts`);
  ok(/"areaAlertCreate\.sendPaid": ".*\{\{price\}\}",/.test(s), `${lang}: sendPaid`);
  ok(/"longTerm\.buy": ".*\{\{price\}\}",/.test(s), `${lang}: longTerm.buy`);
}
console.log(`T1.9GD OK (${n} checks)`);
