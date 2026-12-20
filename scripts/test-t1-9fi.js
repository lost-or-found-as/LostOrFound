// scripts/test-t1-9fi.js
// T1.9FI: the portal registers many found items. A member acts for the organization through
// /org/:orgId/as/..., which only reaches a short list of the app's own routes as the
// organization's account; the organization has its own daily limits; registered_by keeps who did
// it; the organization's address places the items.
//   node .\scripts\test-t1-9fi.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const auth = read("server/mw/auth.js");
ok(/if \(req\.orgActing && req\.user\?\.id\) return next\(\);/.test(auth), "auth lets an organization request through");
ok(!/req\.header\([^)]*org/i.test(auth) && !/req\.(body|query)\.orgActing/.test(auth), "nothing from the client can set it");

const org = read("server/routes/org.js");
const allowBlock = org.slice(org.indexOf("const ACT_ALLOWED"), org.indexOf("const actAllowed"));
ok(/\["POST", new RegExp\(`\^\/reports\$`\)\]/.test(allowBlock) && /image-analysis/.test(allowBlock) && /signed-upload/.test(allowBlock), "registering is allowed");
ok(!/DELETE/.test(allowBlock) && !/account/.test(allowBlock) && !/mine/.test(allowBlock) && !/share/.test(allowBlock), "no delete, account, share or list of own cases");
ok(/if \(!actAllowed\(req\.method, req\.path\)\) return res\.status\(404\)/.test(org), "anything else is 404");
ok(/router\.use\(\s*"\/:orgId\/as",\s*requireUser,\s*orgs\.requireOrgMember\(\),/.test(org), "member checked first");
ok(/req\.user = \{ id: req\.org\.account_user_id/.test(org), "acts as the organization's account");
ok(/router\.patch\("\/:orgId", requireUser, orgs\.requireOrgMember\(\{ role: "ADMIN" \}\)/.test(org), "only admins set the address");

ok(/orgFoundReports: \{ account: 300/.test(read("server/lib/rateLimits.js")), "organization limit");
const reports = read("server/routes/reports.js");
ok(/name: req\.orgActing \? "orgFoundReports" : "foundReports"/.test(reports), "organization uses its own limit");
ok(/\.\.\.\(req\.orgActing \? \{ registered_by: req\.orgActing\.memberUserId \} : \{\}\)/.test(reports), "who registered");
ok(/req\.orgActing \? ORG_DAILY_LIMIT/.test(read("server/routes/imageAnalysis.js")), "photo suggestions for organizations");

const sql = read("supabase/migrations/20261220230000_t1_9fi_organization_place.sql");
ok(/add column if not exists lat double precision/.test(sql) && /organizations_place_check/.test(sql), "address and point");

const js = read("server/portal/portal.js");
ok(/custody: "HANDED_IN"/.test(js) && /lat: org\.lat/.test(js), "items placed at the organization, handed in there");
ok(/jpegCopy\(card\.file, 768, 0\.7\)/.test(js), "small copy for the suggestion (under the server's size limit)");
ok(/client_request_id: c\.requestId/.test(js), "a retry does not make a second case");

console.log(`OK: T1.9FI ${n} checks`);
