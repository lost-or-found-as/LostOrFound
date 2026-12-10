// scripts/test-t1-9dh.js
// T1.9DH: «Del på Facebook» and «Send lenke» do different things: Facebook's own share page with
// the link, and the phone's share sheet (SMS, Messenger, e-mail), with a line that says so.
//   node .\scripts\test-t1-9dh.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const sheet = read("src/ui/ShareCaseSheet.tsx");
ok(/facebook\.com\/sharer\/sharer\.php\?u=\$\{encodeURIComponent\(pageUrl\)\}/.test(sheet), "Facebook opens its own share page");
ok(/label=\{t\("shareSheet\.facebook"\)\}[^\n]*onPress=\{\(\) => void shareOnFacebook\(\)\}/.test(sheet), "Facebook button");
ok(/label=\{t\("shareSheet\.sendLink"\)\}[^\n]*onPress=\{\(\) => void share\(\)\}/.test(sheet), "send link uses the share sheet");
ok(/catch \{\s*await share\(\);/.test(sheet), "falls back to the share sheet");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"]) for (const k of ["shareSheet.sendLink", "shareSheet.sendLinkHint"]) ok(read(f).includes(`"${k}":`), `${k} in ${f}`);
console.log(`T1.9DH OK (${n} checks)`);
