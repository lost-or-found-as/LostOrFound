// scripts/test-t1-9cs.js
// T1.9CS: observation fixes from testing - the pin can be moved on the map, the owner is asked
// "Har du fått den tilbake?", the chat warning no longer says "meet in a public place", and a
// failed observation load is logged on the server with a clean code.
//   node .\scripts\test-t1-9cs.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const create = read("app/observation-create.tsx");
// T1.9DY: done on the scroll view directly (no re-draw mid-tap).
ok(/pointerEvents="none"/.test(create) && /<MapPickerModal/.test(create) && !/mapTouching/.test(create), "the page map is a preview; the place is chosen in the full-screen picker (T1.9EO)");
const chat = read("app/observation-chat/[id].tsx");
ok(/observation\.resolution\.questionOwnerNamed/.test(chat) && /observation\.resolution\.questionOwner"/.test(chat), "owner question");
ok(/question \?\? t\("observation\.resolution\.question"\)/.test(read("src/ui/ObservationResolution.tsx")), "observer keeps the old question");
const srv = read("server/routes/observationChat.js");
ok(/role, pet_name: petName/.test(srv), "server sends role and pet name");
const obs = read("server/routes/observations.js");
ok(/console\.warn\("\[observations\] load failed"/.test(obs) && /error:"OBSERVATION_LOAD_FAILED"\}\);\}\}\);/.test(obs), "load failure logged, clean code");
const no = read("src/i18n/locales/no.ts");
ok(/"chat\.safety": "Del aldri bankkort-, BankID- eller passordopplysninger\."/.test(no), "no public-place line");
ok(/"observation\.resolution\.questionOwner": "Har du fått den tilbake\?"/.test(no), "Norwegian owner question");
console.log(`OK: T1.9CS observation fixes ${n} checks`);
