// scripts/test-t1-9ft.js
// T1.9FT: Swedish. Every app text, item name and push text exists in Swedish, with the same
// placeholders as English, and the server and app both offer it.
//   node .\scripts\test-t1-9ft.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const entries = (f) => {
  const out = {};
  for (const m of read(f).matchAll(/^\s*("(?:[^"\\]|\\.)+")\s*:\s*\n?\s*("(?:[^"\\]|\\.)*")/gm)) out[JSON.parse(m[1])] = JSON.parse(m[2]);
  return out;
};
const en = entries("src/i18n/locales/en.ts");
const sv = entries("src/i18n/locales/sv.ts");
const ph = (t) => (String(t).match(/\{\{\s*\w+\s*\}\}/g) || []).map((x) => x.replace(/\s/g, "")).sort().join();
const missing = Object.keys(en).filter((k) => !(k in sv));
ok(missing.length === 0, `Swedish misses ${missing.length} keys, e.g. ${missing.slice(0, 5).join(", ")}`);
const badPh = Object.keys(en).filter((k) => k in sv && ph(en[k]) !== ph(sv[k]));
ok(badPh.length === 0, `placeholders differ: ${badPh.slice(0, 5).join(", ")}`);
ok(Object.values(sv).every((v) => v.trim().length > 0), "no empty Swedish text");
ok(!Object.values(sv).some((v) => /[æøÆØ]/.test(v)), "no Norwegian letters left in Swedish");
ok(sv["lang.name.sv"] === "Svenska" && en["lang.name.sv"] === "Swedish", "language name");

ok(/\{ code: "sv", nativeName: "Svenska", locale: "sv-SE", ready: true \}/.test(read("src/i18n/languages.ts")), "Swedish offered in the app");
ok(/= \{ en, no, de, sv \}/.test(read("src/i18n/translate.ts")), "Swedish dictionary loaded");
ok(/SUPPORTED_LANGUAGES = \["no", "en", "de", "sv"\]/.test(read("server/lib/languages.js")), "server knows Swedish");

const catalog = read("src/i18n/catalog.ts");
ok((catalog.match(/ sv: "/g) || []).length === (catalog.match(/ de: "/g) || []).length, "every item, category and colour has a Swedish name");
const server = JSON.parse(read("server/data/itemCatalog.json"));
ok(Object.values(server.items).every((e) => e.sv), "server item names in Swedish (run build-server-catalog.js)");

const sEn = JSON.parse(read("server/locales/en.json"));
const sSv = JSON.parse(read("server/locales/sv.json"));
const sMissing = Object.keys(sEn).filter((k) => !k.startsWith("email.") && !(k in sSv));
ok(sMissing.length === 0, `server Swedish misses ${sMissing.join(", ")}`);
ok(Object.keys(sSv).every((k) => ph(sEn[k]) === ph(sSv[k])), "server placeholders match");

console.log(`OK: T1.9FT ${n} checks (${Object.keys(sv).length} app texts, ${Object.keys(sSv).length} server texts)`);
