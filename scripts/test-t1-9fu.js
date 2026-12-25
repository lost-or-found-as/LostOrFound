// scripts/test-t1-9fu.js
// T1.9FU: Swedish links in «Hvor ellers bør du lete?» and the Swedish chip registry.
//   node .\scripts\test-t1-9fu.js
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
  "https://polisen.se/tjanster-tillstand/hittegods/forlustanmalan/",
  "https://sl.se/en/help-and-contact/lost-property",
  "https://www.swedavia.se/arlanda/service/hittegods/",
  "https://www.nobina.se/vasttrafik/hittegods/lost-and-found",
  "https://www.swedavia.com/landvetter/service/lost-property--airport-bus",
]) ok(lib.includes(`"${url}"`), `link ${url}`);
ok(/const sweden = region === "SE"/.test(lib), "Swedish branch by phone region");
ok(/if \(inStockholmArea\(input\.lat, input\.lng\)\)/.test(lib), "SL and Arlanda only around Stockholm");
ok(/else if \(inGothenburgArea\(input\.lat, input\.lng\)\)/.test(lib), "Vasttrafik and Landvetter only around Gothenburg");

const box = (name) => {
  const m = lib.match(new RegExp(`export function ${name}[\\s\\S]*?return (lat[^;]+);`));
  ok(m, `${name} found`);
  return new Function("lat", "lng", `return ${m[1]};`);
};
const sthlm = box("inStockholmArea");
const gbg = box("inGothenburgArea");
ok(sthlm(59.33, 18.07) && !gbg(59.33, 18.07), "Stockholm is Stockholm");
ok(gbg(57.71, 11.97) && !sthlm(57.71, 11.97), "Gothenburg is Gothenburg");
ok(!sthlm(55.6, 13.0) && !gbg(55.6, 13.0), "Malmo gets the general transport tip");

const pet = read("src/lib/petSearchTips.ts");
ok(pet.includes('"https://jordbruksverket.se/hundregistret"'), "dog register link");
ok(pet.includes('"https://jordbruksverket.se/kattregistret"'), "cat register link");
ok(/kind === "CAT" \? SE_CAT_REGISTER_URL : SE_DOG_REGISTER_URL/.test(pet), "cat or dog register by kind");
ok(/chipTip\(regionCode, kind\)/.test(pet), "kind passed to the chip tip");
ok(read("src/ui/PetSearchTips.tsx").includes('t(item.linkLabel ?? "petTips.openLink")'), "link label follows the registry");

const keys = ["whereElse.policeSe.title", "whereElse.policeSe.body", "whereElse.sl.title", "whereElse.sl.body",
  "whereElse.arlanda.title", "whereElse.arlanda.body", "whereElse.vasttrafik.title", "whereElse.vasttrafik.body",
  "whereElse.landvetter.title", "whereElse.landvetter.body", "petTips.item.chipSe", "petTips.openLinkSe"];
for (const lang of ["en", "no", "sv"]) {
  const src = read(`src/i18n/locales/${lang}.ts`);
  for (const k of keys) ok(src.includes(`"${k}":`), `${lang} has ${k}`);
}

console.log(`T1.9FU OK (${n} checks)`);
