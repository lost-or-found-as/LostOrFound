// scripts/test-t1-9fl.js
// T1.9FL: the password reset e-mail links to an https page on our server, which opens the app
// (lostorfound://auth-callback?next=new-password) with the code from the link, by itself and with
// a button. A used or expired link shows how to get a new one.
//   node .\scripts\test-t1-9fl.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert(c, m); n++; };

ok(/const recoveryRedirect = useMemo\(\(\) => `\$\{API_BASE_URL\}\/auth\/reset`, \[\]\);/.test(read("app/(auth)/login.tsx")), "reset link goes to the web page");
const route = read("server/routes/authPages.js");
ok(/router\.get\("\/reset"/.test(route) && /Referrer-Policy", "no-referrer"/.test(route), "page served without leaking the code");
for (const lang of ["no", "en"]) {
  const html = read(`server/legal/reset.${lang}.html`);
  ok(/lostorfound:\/\/auth-callback\?/.test(html) && /q\.set\("next", "new-password"\)/.test(html), `${lang}: opens the app at new password`);
  ok(/\(location\.hash \|\| ""\)/.test(html), `${lang}: keeps tokens in the fragment`);
  ok(/q\.get\("error"\) \|\| h\.get\("error"\)/.test(html), `${lang}: used or expired link explained`);
  ok(/<a id="open" class="btn"/.test(html), `${lang}: a button the user can press`);
}
console.log(`OK: T1.9FL ${n} checks`);
