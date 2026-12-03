// scripts/test-t1-9cb-glasses.js
// T1.9CB: glasses and sunglasses are in a shared match group; the group rows only use real items.
//   node .\scripts\test-t1-9cb-glasses.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const mig = read("supabase/migrations/20261203100000_t1_9cb_glasses_match_group.sql");
ok(/create or replace function public\.object_compatibility_level/.test(mig), "function replaced");
ok(/\(2, array\['GLASSES','SUNGLASSES'\]\)/.test(mig), "glasses and sunglasses are near");
ok(/\(1, array\['GLASSES','SUNGLASSES','GLASSES_CASE'\]\)/.test(mig), "glasses case is related");
ok(/\(2, array\['WALLET','CARD_HOLDER'\]\)/.test(mig) && /\(1, array\['WATER_BOTTLE','THERMOS','BABY_BOTTLE'\]\)/.test(mig), "earlier groups kept");
ok(/perform public\.refresh_matches_for_report\(r\.id\)/.test(mig) && /exception when others/.test(mig), "active glasses cases are matched again, safely");
const catalog = read("src/i18n/catalog.ts");
for (const key of ["GLASSES", "SUNGLASSES", "GLASSES_CASE"]) ok(new RegExp(`key: "${key}"`).test(catalog), `${key} exists`);

console.log(`OK: T1.9CB glasses ${n} checks`);
