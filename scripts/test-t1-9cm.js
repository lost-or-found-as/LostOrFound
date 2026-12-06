// scripts/test-t1-9cm.js
// T1.9CM: look-alike items match each other (all earlier groups kept, the new rows use real items).
//   node .\scripts\test-t1-9cm.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const mig = read("supabase/migrations/20261206300000_t1_9cm_lookalike_match_groups.sql");
const prev = read("supabase/migrations/20261203100000_t1_9cb_glasses_match_group.sql");
const rows = (sql) => [...sql.matchAll(/\((\d), array\[([^\]]+)\]\)/g)].map((m) => `${m[1]}:${m[2]}`);
const catalog = require(path.join(root, "server/data/itemCatalog.json"));

ok(/create or replace function public\.object_compatibility_level/.test(mig), "function replaced");
for (const row of rows(prev)) ok(rows(mig).includes(row), `earlier group kept: ${row}`);
ok(/\(2, array\['TABLET','E_READER'\]\)/.test(mig) && /\(2, array\['SKI_POLE','TREKKING_POLE'\]\)/.test(mig), "near pairs");
ok(/\(1, array\['GOGGLES','SUNGLASSES','SWIM_GOGGLES'\]\)/.test(mig), "goggles related to sunglasses");
ok(/\(1, array\['HEARING_AID','EARBUDS','SINGLE_EARBUD'\]\)/.test(mig), "hearing aid related to earbuds");
ok(/\(1, array\['KEYS','CAR_KEYS','ACCESS_TAG','TRACKER_TAG'\]\)/.test(mig), "key ring items related");
for (const row of rows(mig))
  for (const key of row.split(":")[1].match(/'([A-Z_]+)'/g).map((k) => k.slice(1, -1)))
    ok(!!catalog.items[key], `${key} is a real item`);
ok(/perform public\.refresh_matches_for_report\(r\.id\)/.test(mig) && /exception when others/.test(mig), "affected active cases are matched again, safely");
ok(/public\.canonical_item_key\(subcategory_key\) in \(/.test(mig), "refresh uses canonical keys");

console.log(`OK: T1.9CM look-alike match groups ${n} checks`);
