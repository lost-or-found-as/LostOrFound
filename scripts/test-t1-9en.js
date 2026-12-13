// scripts/test-t1-9en.js
// T1.9EN (Sentry LOST-OR-FOUND-APP-K, Android 13.12): a Google sign-in comes back twice on Android
// (in-app browser and the auth-callback link). Both paths now accept a session the other made.
//   node .\scripts\test-t1-9en.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const cb = read("app/(auth)/auth-callback.tsx");
ok(/async function sessionSoon\(ms = 4000\)/.test(cb) && /realSession\(\(await supabase\.auth\.getSession\(\)\)\.data\.session\)/.test(cb), "callback waits for a session");
ok(/session\.user\.is_anonymous !== true/.test(cb) && /user\.is_anonymous !== true/.test(read("src/lib/socialSignIn.ts")), "a guest session does not count as signed in");
ok(/if \(error && !\(await sessionSoon\(2500\)\)\) throw error;/.test(cb), "a used code is fine when a session exists");
ok(/\} else if \(await sessionSoon\(\)\) \{/.test(cb), "a link without tokens is fine when the other path signed in");
const social = read("src/lib/socialSignIn.ts");
ok(/if \(await signedIn\(\)\) return;\s*throw codedError\("SIGN_IN_CANCELLED"\);/.test(social), "a dismissed browser with a session is a success");
ok(/catch \(e\) \{\s*if \(await signedIn\(\)\) return;\s*throw e;/.test(social), "a failed exchange with a session is a success");

console.log(`T1_9EN_OK: ${n} checks passed`);
