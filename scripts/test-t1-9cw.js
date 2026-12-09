// scripts/test-t1-9cw.js
// T1.9CW: a tip about a lost pet reads «Noen kan ha sett Pusur», not «Noen har sett gjenstanden»:
// a tip is not a sure sighting, and a pet is named.
//   node .\scripts\test-t1-9cw.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");
const root = path.join(__dirname, "..");
let n = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };

const stubs = {
  "./config": { API_BASE_URL: "http://test" },
  "./supabase": { supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } },
  "./reportCommerce": { createReportOrder: async () => ({}), activateTestReportOrder: async () => ({}) },
};
const { activityText } = requireTs(path.join(root, "src/lib/reportActivity.ts"), stubs);
const seen = { type: "OBSERVATION", at: "2026-12-09T19:00:00Z", observationId: "o1", kind: "SEEN", isNew: true };
const found = { ...seen, kind: "FOUND" };
eq(activityText(seen, "LOST", { animal: true, name: "Pusur" }), { key: "caseDetail.activity.observationSeenNamed", params: { name: "Pusur" }, tone: "new" }, "named pet");
eq(activityText(found, "LOST", { animal: true, name: " " }).key, "caseDetail.activity.observationFoundPet", "pet without a name");
eq(activityText(seen, "LOST").key, "caseDetail.activity.observationSeen", "an item, as before");
eq(activityText(seen, "LOST", { animal: false, name: "Pusur" }).params, {}, "a name only for pets");

const no = fs.readFileSync(path.join(root, "src/i18n/locales/no.ts"), "utf8");
const en = fs.readFileSync(path.join(root, "src/i18n/locales/en.ts"), "utf8");
ok(/"caseDetail\.activity\.observationSeenNamed": "Noen kan ha sett \{\{name\}\}"/.test(no), "no text");
ok(/"caseDetail\.activity\.observationSeenNamed": "Someone may have seen \{\{name\}\}"/.test(en), "en text");
ok(!/"Noen har sett (gjenstanden|dyret|den)"/.test(no), "no sure wording left");
ok(/activityText\(event, r\.type, \{ animal, name: r\.pet_name \}\)/.test(fs.readFileSync(path.join(root, "app/report-details/[id].tsx"), "utf8")), "case passes the pet");

console.log(`T1.9CW OK (${n} checks)`);
