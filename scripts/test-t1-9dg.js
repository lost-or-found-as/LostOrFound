// scripts/test-t1-9dg.js
// T1.9DG: a historic case is free during the pilot (EXTENSION_PILOT_FREE), like extensions:
// no store purchase (which failed with STORE_NOT_READY), no test-payment wording, no consent box.
//   node .\scripts\test-t1-9dg.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const route = read("server/routes/reportCommerce.js");
ok(/\(productCode === "REPORT_REACTIVATION" \|\| !!longTermRequest\) && extensionPilotFree\(\)/.test(route), "historic order is free in the pilot");
ok(/String\(order\.product_code \|\| ""\)\.startsWith\("LONG_TERM_WATCH"\)\) &&\s*order\.price_snapshot\?\.pilot_free === true/.test(route), "a free historic order can be activated by anyone");
ok(/pilotFree: extensionPilotFree\(\)/.test(route), "the quote says it is free");
const sheet = read("src/ui/LongTermSheet.tsx");
ok(/const free = !!quote\?\.pilotFree;/.test(sheet), "sheet reads the pilot flag");
ok(/\{!free && <Text style=\{styles\.test\}>/.test(sheet) && /\{!free && <WithdrawalConsent/.test(sheet), "no test notice or consent when free");
ok(/disabled=\{!quote \|\| loading \|\| \(!free && !consent\)\}/.test(sheet), "free needs no consent");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"]) ok(read(f).includes('"longTerm.confirmFree":'), `button text in ${f}`);
console.log(`T1.9DG OK (${n} checks)`);
