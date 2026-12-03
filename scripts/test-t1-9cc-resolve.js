// scripts/test-t1-9cc-resolve.js
// T1.9CC: the owner (the one who lost something) marks the case solved alone; both cases close
// and the helper is told. A helper's proposal still waits for the owner.
//   node .\scripts\test-t1-9cc-resolve.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const route = read("server/routes/resolutions.js");
ok(/if\(ownerAndHelper\(kind,p\)\?\.owner===req\.user\.id\)\{const proposal=await closeByOwner\(/.test(route), "owner closes at once");
ok(/await closeAndAward\(kind,id,p,now\);/.test(route) && /push\.resolutionClosedByOwner\.title/.test(route), "cases closed, helper told");
ok(/existing\.data&&existing\.data\.requested_from===req\.user\.id\?existing\.data:null/.test(route), "a helper's pending proposal is accepted, not duplicated");
ok(/if\(existing\.data\)return res\.status\(409\)/.test(route), "a helper still waits for the owner");
ok(/isOwner:ownerAndHelper\(kind,p\)\?\.owner===req\.user\.id/.test(route), "the app knows who is the owner");

// The owner is the lost side of a match and the case owner of a sighting (resolutionCore loads the
// database client, so its source is checked instead of requiring it).
ok(/kind === "OBSERVATION" \? \{ owner: p\.b, helper: p\.a \} : \{ owner: p\.a, helper: p\.b \}/.test(read("server/lib/resolutionCore.js")), "owner and helper per kind");

ok(/resolution\?\.isOwner \? "resolution\.owner\.title"/.test(read("app/chat/[matchId].tsx")), "match chat: owner wording");
ok(/resolution\?\.isOwner \? "resolution\.owner\.title"/.test(read("src/ui/ObservationResolution.tsx")), "sighting: owner wording");
ok(/setNotice\(j\?\.closed \? "closed" : "sent"\)/.test(read("src/lib/observationResolution.ts")), "closed notice for the owner");
for (const lang of ["no", "en", "de"]) ok(JSON.parse(read(`server/locales/${lang}.json`))["push.resolutionClosedByOwner.body"], `push text (${lang})`);
for (const lang of ["no", "en"]) ok(read(`src/i18n/locales/${lang}.ts`).includes('"resolution.owner.confirm":'), `app text (${lang})`);
console.log(`OK: T1.9CC resolve ${n} checks`);
