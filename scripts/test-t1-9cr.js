// scripts/test-t1-9cr.js
// T1.9CR: an admin screen opened straight from a notice without the second step (2FA) sends the
// admin to the code screen instead of showing "could not load"; other load errors reach Sentry and
// the server log.
//   node .\scripts\test-t1-9cr.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const lib = read("src/lib/adminAccess.ts");
ok(/=== "ADMIN_MFA_REQUIRED"/.test(lib), "recognises the server's answer");
for (const [file, next] of [["app/feedback-admin.tsx", "/feedback-admin"], ["app/safety-reports.tsx", "/safety-reports"]]) {
  const s = read(file);
  ok(new RegExp(`adminMfaNeeded\\(e\\)\\) \\{\\s*router\\.replace\\(\\{ pathname: "/admin-mfa", params: \\{ next: "${next}" \\} \\}\\)`).test(s), `${file} sends the admin to the code screen`);
}
ok(/reportHandledError\(e, "admin\.feedback"/.test(read("app/feedback-admin.tsx")), "other errors reach Sentry");
ok(/console\.warn\("\[feedback\] admin list failed"/.test(read("server/routes/feedback.js")), "server logs the failure");
const mfa = read("app/admin-mfa.tsx");
ok(/ADMIN_TARGETS = new Set\(\["\/safety-reports", "\/feedback-admin"(, "\/held-photos")?\]\)/.test(mfa), "code screen returns to the admin screens");
console.log(`OK: T1.9CR admin screens and 2FA ${n} checks`);
