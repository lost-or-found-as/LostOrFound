// scripts/test-t1-9fj.js
// T1.9FJ: staff register a found item for their organization from the app. The choice shows only
// for members (empty list while the portal is hidden), the case goes through /org/<id>/as so the
// organization owns it, it is handed in there, photos follow the same way, and a receipt replaces
// the case screen.
//   node .\scripts\test-t1-9fj.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const lib = read("src/lib/orgs.ts");
ok(/\/org\/me/.test(lib) && /if \(!res\.ok\) return \[\];/.test(lib) && /catch \{\s*return \[\];/.test(lib), "no organizations when the portal is hidden or on errors");
ok(/organizationBase = \(organizationId: string\) => `\/org\/\$\{encodeURIComponent\(organizationId\)\}\/as`/.test(lib), "calls go through the organization route");

const reg = read("app/(report)/register.tsx");
ok(/type === "FOUND" && !isEdit && orgs\.length > 0 &&/.test(reg), "choice only for found items, new cases, members");
ok(/fetch\(`\$\{API_BASE_URL\}\$\{base\}\/reports`/.test(reg), "case created through the organization when chosen");
ok(/body\.custody = "HANDED_IN";\s*body\.custody_place = chosenOrg\.name;/.test(reg), "handed in at the organization");
ok(/uploadImages\(reportId, images, base\)/.test(reg) && /setImageRetry\(\{ reportId, uris: failed, base \}\)/.test(reg), "photos the same way, also on retry");
ok(/router\.replace\(\{ pathname: "\/org-receipt"/.test(reg), "receipt instead of the case screen");
ok(/type === "FOUND" && !chosenOrg &&/.test(reg), "no custody question for the organization");

const images = read("src/lib/images.ts");
ok(/sortOrder=0,base=""\)/.test(images) && /\$\{API_BASE_URL\}\$\{base\}\/storage\/signed-upload/.test(images) && /\$\{API_BASE_URL\}\$\{base\}\/reports\/\$\{encodeURIComponent\(reportId\)\}\/images/.test(images), "image upload takes the organization route");

const receipt = read("app/org-receipt.tsx");
ok(/params: \{ type: "FOUND" \}/.test(receipt) && /orgReceipt\.another/.test(receipt), "register another");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
for (const k of ["register.forOrg.title", "register.forOrg.myself", "register.forOrg.body", "register.forOrg.send", "orgReceipt.title", "orgReceipt.body", "orgReceipt.bodyNoTitle", "orgReceipt.another", "orgReceipt.done"]) {
  ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `text ${k}`);
}
console.log(`OK: T1.9FJ ${n} checks`);
