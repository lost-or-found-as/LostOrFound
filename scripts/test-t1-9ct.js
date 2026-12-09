// scripts/test-t1-9ct.js
// T1.9CT: a lost animal's lock screen says when it was last seen ("Sist sett 19:32"), in the
// phone's time zone; a dropped connection ("fetch failed: avbrutt") reads as a network problem.
//   node .\scripts\test-t1-9ct.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const la = require(path.join(root, "server/lib/liveActivities.js"));
const now = Date.parse("2026-12-09T19:00:00Z");
const cat = { type: "LOST", status: "ACTIVE", category: "PETS", subcategory_key: "CAT", pet_name: "Pusur", occurred_at: "2026-12-09T10:00:00Z" };
ok(la.caseProps(cat, { tips: 2, lastSeenAt: "2026-12-09T18:32:00Z", timeZone: "Europe/Oslo" }, "no", now).detail === "Sist sett 19:32 · 2 tips", "today: time only, first");
ok(la.lastSeenText("no", Date.parse("2026-12-08T18:32:00Z"), "Europe/Oslo", now) === "Sist sett 8. des. 19:32", "earlier day: date and time");
ok(la.lastSeenText("en", Date.parse("2026-12-09T18:32:00Z"), "Bad/Zone", now) === "Last seen 19:32", "unknown zone falls back to Oslo");
ok(la.caseProps({ ...cat, category: "PERSONAL", subcategory_key: "WALLET" }, { tips: 1, lastSeenAt: "2026-12-09T18:32:00Z" }, "no", now).ended, "not for items (T1.9CU: items are not followed at all)");
ok(la.caseProps(cat, { tips: 0 }, "no", now).detail === require(path.join(root, "server/locales/no.json"))["liveActivity.none"], "no sighting: as before");
const src = fs.readFileSync(path.join(root, "server/lib/liveActivities.js"), "utf8");
ok(/report_owner_sightings/.test(src) && /push_installations/.test(src), "owner tips and phone time zone used");
const ue = fs.readFileSync(path.join(root, "src/lib/userError.ts"), "utf8");
ok(/fetch failed/.test(ue), "fetch failed reads as a network problem");
console.log(`OK: T1.9CT last seen on the lock screen ${n} checks`);
