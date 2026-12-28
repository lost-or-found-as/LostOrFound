// scripts/test-t1-9gn.js
// T1.9GN: when Apple's own sign-in fails (ERR_REQUEST_UNKNOWN etc.), the user gets a clear message
// instead of the general error.
//   node .\scripts\test-t1-9gn.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const ue = read("src/lib/userError.ts");
for (const code of ["ERR_REQUEST_UNKNOWN", "ERR_REQUEST_FAILED", "ERR_REQUEST_NOT_HANDLED", "APPLE_SIGNIN_UNAVAILABLE", "APPLE_NO_TOKEN"]) {
  ok(ue.includes(`  ${code}: "errors.appleSignInFailed",`), `${code} mapped`);
}
for (const lang of ["en", "no", "sv"]) ok(/"errors\.appleSignInFailed": ".+Apple/.test(read(`src/i18n/locales/${lang}.ts`)), `${lang}: text`);
ok(read("src/i18n/locales/no.ts").includes("Sjekk at du er logget inn med Apple-ID i Innstillinger"), "no: wording");
console.log(`T1.9GN OK (${n} checks)`);
