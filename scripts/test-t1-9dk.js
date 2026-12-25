// scripts/test-t1-9dk.js
// T1.9DK: «Hvor ellers bør du lete?» on lost cases: fits the item and the country, real links in Norway.
//   node .\scripts\test-t1-9dk.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const lib = read("src/lib/whereElse.ts");
for (const url of [
  "https://www.politiet.no/tjenester/hittegods",
  "https://ruter.no/hjelp/hittegods",
  "https://www.vy.no/kundeservice/hittegods",
  "https://avinor.no/flyplass/praktisk-informasjon/tjenester-og-fasiliteter/hittegods",
  "https://www.icloud.com/find",
  "https://www.google.com/android/find",
]) ok(lib.includes(`"${url}"`), `link ${url}`);
ok(/CARD_ITEMS = new Set\(\["WALLET", "CARD_HOLDER", "BANK_CARD"\]\)/.test(lib), "cards first for wallets");
ok(/ID_ITEMS = new Set\(\["PASSPORT", "ID_CARD", "DRIVER_LICENSE"\]\)/.test(lib), "ID documents to the police");
ok(/FINDABLE = new Set\(\["MOBILE_PHONE"/.test(lib), "find my device for electronics");
ok(/if \(inRuterArea\(input\.lat, input\.lng\)\) out\.push\(\{ id: "ruter"/.test(lib), "Ruter only around Oslo");
ok(/lat >= 59\.5 && lat <= 60\.4 && lng >= 10\.2 && lng <= 11\.4/.test(lib), "Ruter area box");
ok(/const region = String\(input\.regionCode \|\| ""\)\.toUpperCase\(\);/.test(lib) && /const norway = region === "NO"/.test(lib) && /policeAbroad/.test(lib), "other countries get general advice");

const card = read("src/ui/WhereElseCard.tsx");
ok(/accessibilityRole="link"/.test(card) && /Linking\.openURL/.test(card) && /minHeight: 44/.test(card), "links are real, tappable rows");
const det = read("app/report-details/[id].tsx");
ok(/\{lost && !animal && !closed && <WhereElseCard /.test(det), "shown on open lost cases, not animals");

const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
const ids = [...new Set([...lib.matchAll(/title: "(whereElse\.[a-zA-Z]+)\.title"/g)].map((m) => m[1]))];
ok(ids.length === 16, "all sixteen items found in source (T1.9FU added five for Sweden)");
for (const id of ids) for (const part of ["title", "body"]) ok(no.includes(`"${id}.${part}":`) && en.includes(`"${id}.${part}":`), `${id}.${part}`);
for (const k of ["whereElse.title", "whereElse.opensWeb"]) ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), k);

console.log(`OK: T1.9DK where else to look ${n} checks`);
