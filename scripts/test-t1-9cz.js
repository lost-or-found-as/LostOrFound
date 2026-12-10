// scripts/test-t1-9cz.js
// T1.9CZ: on «Noen har funnet den», «Hvor nå» says «Finneren» (not «observatøren») and names the
// item, the animal or the pet; the sender of the observation reads «Du …».
//   node .\scripts\test-t1-9cz.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
const keys = ["itemHeld", "itemHeldPet", "itemHeldNamed", "itemKnown", "itemKnownPet", "itemKnownNamed", "itemHeldMine", "itemKnownMine"];
for (const k of keys) ok(no.includes(`"observation.detail.${k}":`) && en.includes(`"observation.detail.${k}":`), `${k} in no/en`);
ok(!/observatør/i.test(no.split("\n").filter((l) => l.includes('"observation.')).join("\n")), "no «observatør» in observation texts");
ok(/"observation\.detail\.itemHeldNamed": "Finneren har \{\{name\}\} hos seg\."/.test(no), "pet named");

const screen = read("app/observation/[id].tsx");
ok(/t\(whereNowKey, \{ name: petName \}\)/.test(screen), "screen uses the chosen text");
ok(/!isOwner\s*\? o\?\.has_item \? "observation\.detail\.itemHeldMine"/.test(screen), "sender reads «Du …»");
ok(/reports\(id,title,location_label,category,subcategory_key,color,brand,pet_name\)/.test(read("server/routes/observations.js")), "server sends the pet's name");
console.log(`T1.9CZ OK (${n} checks)`);
