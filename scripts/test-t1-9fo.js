// scripts/test-t1-9fo.js
// T1.9FO: accounts with an authenticator app (admins) confirm with its code in the portal before
// it opens, so the server treats the session as two-step (aal2), as in the app.
//   node .\scripts\test-t1-9fo.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const js = read("server/portal/portal.js");
ok(/getAuthenticatorAssuranceLevel\(\)/.test(js) && /nextLevel === "aal2" && data\?\.currentLevel !== "aal2"/.test(js), "asks only when the account has a second step");
ok(/if \(await needsSecondStep\(\)\) return mfaScreen\(\);/.test(js), "before anything else in the portal");
const routeBody = js.slice(js.indexOf("async function route()"));
ok(routeBody.indexOf("needsSecondStep") < routeBody.indexOf('api("/org/me")'), "before the server is asked who you are");
ok(/challengeAndVerify\(\{ factorId: factor\.id, code \}\)/.test(js) && /f\.status === "verified"/.test(js), "verifies with the account's own authenticator");
ok(/autocomplete="one-time-code"/.test(js) && /inputmode="numeric"/.test(js), "code field fills from the phone");
ok(!/console\.\w+\([^)]*[,(]\s*code\s*[,)]/.test(js.slice(js.indexOf("function mfaScreen"), js.indexOf("// ---------- Routing"))), "the code is never logged");

const no = JSON.parse(read("server/portal/locales/no.json"));
const en = JSON.parse(read("server/portal/locales/en.json"));
ok(Object.keys(no).sort().join() === Object.keys(en).sort().join(), "portal locale parity");
for (const k of ["mfa.title", "mfa.body", "mfa.code", "mfa.confirm", "mfa.signedInAs", "mfa.sixDigits", "mfa.wrong", "mfa.noFactor"]) ok(k in no, `locale ${k}`);

console.log(`OK: T1.9FO ${n} checks`);
