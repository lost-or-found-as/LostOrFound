// scripts/test-t1-9fx.js
// T1.9FX: a quick action from the app icon while nobody is signed in: a lost report goes to the
// sign-in screen first; a found report starts a guest session so the place name can be looked up.
//   node .\scripts\test-t1-9fx.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const reg = read("app/(report)/register.tsx");
const i = reg.indexOf("// T1.9FX:");
ok(i > 0, "T1.9FX block present");
const block = reg.slice(i, reg.indexOf("}, [draftLoading, isEdit, params.type]);", i));
ok(/if \(draftLoading \|\| isEdit\) return;/.test(block), "not for edits, waits for the draft");
ok(/if \(!live \|\| data\.session\) return;/.test(block), "only when nobody is signed in");
ok(/router\.replace\(\{ pathname: "\/\(auth\)\/login", params: \{ returnTo: "\/\(report\)\/register\?type=LOST", intent: "lost" \} \}\)/.test(block), "lost goes to sign-in and back");
ok(/await ensureFoundIdentity\(\);\s*if \(live\) setIdentityTick/.test(block), "found starts a guest session");
ok(/\}, \[lat, lng, confirmed, identityTick\]\);/.test(reg), "place name is looked up again once the session exists");
ok(/return intent === "lost"/.test(read("app/(auth)/login.tsx")), "sign-in screen explains the lost case");
console.log(`T1.9FX OK (${n} checks)`);
