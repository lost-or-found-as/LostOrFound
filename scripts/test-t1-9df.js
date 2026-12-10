// scripts/test-t1-9df.js
// T1.9DF: five items added after the first test round: wheelchair, documents, bunad, pocket knife
// (tools and outdoors) and bike trailer (vehicles and children); searchable and known to the server.
//   node .\scripts\test-t1-9df.js
"use strict";
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");
const root = path.join(__dirname, "..");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const catalog = requireTs(path.join(root, "src/i18n/catalog.ts"));
const server = require(path.join(root, "server/data/itemCatalog.json"));
const where = (key) => Object.entries(catalog.ITEM_CATALOG).filter(([, l]) => l.some((e) => e.key === key)).map(([c]) => c);
for (const [key, cats] of [["WHEELCHAIR", ["PERSONAL"]], ["DOCUMENTS", ["PERSONAL"]], ["BUNAD", ["CLOTHING_ACCESSORIES"]], ["POCKET_KNIFE", ["TOOLS_HOUSE", "SPORT_OUTDOOR"]], ["BIKE_TRAILER", ["VEHICLE_TRANSPORT", "CHILDREN_FAMILY"]]]) {
  ok(JSON.stringify(where(key)) === JSON.stringify(cats), `${key} in ${cats.join(" and ")}`);
  ok(server.items[key] && server.items[key].no && server.items[key].en, `${key} known to the server (photo suggestions, push texts)`);
}
ok(catalog.itemName("BUNAD", "no") === "Bunad" && catalog.itemName("POCKET_KNIFE", "en") === "Pocket knife / multitool", "names");
ok(!JSON.stringify(catalog.ITEM_CATALOG).toLowerCase().includes("konvolutt"), "no envelope");
console.log(`T1.9DF OK (${n} checks)`);
