// scripts/test-t1-9co.js
// T1.9CO: Google sign-in on Android uses the secure in-app browser (as on iPhone), and a sign-in
// that comes back through the auth-callback link also gets its profile row.
//   node .\scripts\test-t1-9co.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const login = read("app/(auth)/login.tsx");
const google = login.slice(login.indexOf("const signInGoogle"), login.indexOf("const continueAsGuest"));
ok(/await signInWithGoogleInApp\(\);\s*await finishSocial\(\);/.test(google), "Google uses the in-app browser and finishes like Apple");
ok(!/Platform\.OS === "ios"/.test(google), "same flow on both platforms");
ok(!/Linking\.openURL/.test(google), "no hand-off to the phone's browser");
const cb = read("app/(auth)/auth-callback.tsx");
ok(/ensureProfileRow\(uid\)/.test(cb), "callback creates the profile row");
const social = read("src/lib/socialSignIn.ts");
ok(/openAuthSessionAsync\(data\.url, redirectTo\)/.test(social), "in-app browser waits for the redirect");

console.log(`OK: T1.9CO Google sign-in on Android ${n} checks`);
