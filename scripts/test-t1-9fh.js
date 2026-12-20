// scripts/test-t1-9fh.js
// T1.9FH: the business portal's web pages (server/portal), served under /portal behind
// ORG_PORTAL_ENABLED: texts in both languages for every key used, only the public Supabase key
// handed to the browser, not indexed, and invitation links into the portal.
//   node .\scripts\test-t1-9fh.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const no = JSON.parse(read("server/portal/locales/no.json"));
const en = JSON.parse(read("server/portal/locales/en.json"));
const noKeys = Object.keys(no).sort().join("|");
ok(noKeys === Object.keys(en).sort().join("|"), "same keys in Norwegian and English");
ok(Object.values(no).every((v) => String(v).trim()) && Object.values(en).every((v) => String(v).trim()), "no empty text");

const js = read("server/portal/portal.js");
const used = new Set([...js.matchAll(/\bt\("([a-zA-Z0-9_.]+)"/g)].map((m) => m[1]));
for (const k of used) ok(k in no && k in en, `text ${k}`);
for (const prefix of ["status.", "role.", "kind."]) {
  for (const v of prefix === "status." ? ["NEW", "MATCH", "EXPIRING", "HANDED_OVER"] : prefix === "role." ? ["ADMIN", "STAFF"] : ["HOTEL", "SCHOOL", "SHOPPING_CENTRE", "TRANSPORT", "VENUE", "OTHER"]) {
    ok(`${prefix}${v}` in no && `${prefix}${v}` in en, `text ${prefix}${v}`);
  }
}
ok(/const esc = \(v\)/.test(js) && /return esc\(s\);/.test(js), "texts are escaped before they go into the page");
ok(/shouldCreateUser: false/.test(js), "sign-in never creates a new account");
ok(/localStorage\.setItem\("lof\.portal\.invite"/.test(js), "an invitation survives the sign-in link");

const route = read("server/routes/portal.js");
ok(/ORG_PORTAL_ENABLED/.test(route) && /res\.status\(404\)/.test(route), "hidden behind the flag");
ok(/SUPABASE_ANON_KEY/.test(route) && !/SERVICE_ROLE/.test(route), "only the public key");
ok(/X-Robots-Tag", "noindex, nofollow"/.test(route) && /name="robots" content="noindex, nofollow"/.test(read("server/portal/index.html")), "not indexed");
ok(/app\.use\("\/portal",portalRoutes\)/.test(read("server/index.js")), "mounted");

const org = read("server/routes/org.js");
ok(/link: `\$\{portalUrl\(\)\}\/#\/invite\/\$\{invite\.token\}`/.test(org), "invitation link into the portal");
ok(/platformAdmin: adminAccess\(req\.user\.id, req\.authAal\) === "ok"/.test(org), "portal knows who may create organizations");

// No Norwegian words in code or comments (texts live in the locale files).
const code = js.replace(/"[^"\n]*"|`[^`]*`|'[^'\n]*'/g, "");
ok(!/[æøåÆØÅ]/.test(code) && !/[æøåÆØÅ]/.test(read("server/routes/portal.js")), "code and comments in English");

console.log(`OK: T1.9FH ${n} checks`);
