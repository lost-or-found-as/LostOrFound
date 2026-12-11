// scripts/test-t1-9dt.js
// T1.9DT: area alerts up to about 5 km (km or miles) and at most 1 500 pushes, the nearest first.
// T1.9DU: bonus notices keep their text key; one morning report a day; Mine saker realtime fix.
//   node .\scripts\test-t1-9dt.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || "test";

// T1.9DT
const caps = require(path.join(root, "server/lib/areaAlertCaps.js"));
eq(caps.MAX_PUSH_RECIPIENTS, 1500, "cap");
const c = (u, wa, i = u) => ({ recipient_user_id: u, watch_area_id: wa, installation_id: i });
const dist = new Map([["a", 100], ["b", 900], ["c", 300], ["d", 50]]);
const r = caps.limitToNearest([c("u1", "b"), c("u2", "a"), c("u3", "c"), c("u1", "d", "u1-ipad"), c("u4", "x")], dist, 2);
eq(r.send.map((x) => x.installation_id).sort(), ["u1", "u1-ipad", "u2"], "nearest two people, all their phones");
eq(r.skipped.map((x) => [x.recipient_user_id, x.skipReason]), [["u3", "RECIPIENT_CAP"], ["u4", "RECIPIENT_CAP"]], "the rest skipped, unknown distance last");
eq(caps.limitToNearest([c("u1", "a")], dist, 2).skipped, [], "under the cap: nobody skipped");
const disp = read("server/lib/geoAlertDispatch.js");
ok(/if \(people\.size > MAX_PUSH_RECIPIENTS\)/.test(disp) && /geo_alert_watch_area_distances/.test(disp) && /nearest-cap-failed/.test(disp), "dispatch caps, safely");
const mig = read("supabase/migrations/20261211130000_t1_9dt_area_alert_nearest.sql");
ok(/create or replace function public\.geo_alert_watch_area_distances\(p_campaign_id uuid, p_watch_area_ids uuid\[\]\)/.test(mig) && /set search_path = public, extensions/.test(mig), "distance function");
ok(/revoke execute on function public\.geo_alert_watch_area_distances\(uuid, uuid\[\]\) from public, anon, authenticated/.test(mig), "server only");
const p = require(path.join(root, "server/lib/geoAlertPricing.js"));
eq(p.recipientBand(4000, 1500), { kind: "ABOUT", value: 1500, min: 1500, max: null, capped: true }, "capped band");
eq(p.recipientBand(1200, 1500).capped, undefined, "under the cap is a range");
eq([p.tierForRadius(3219), p.tierForRadius(3000), p.tierForRadius(4828)], [2, 2, 3], "2 miles costs like 3 km");
const map = read("app/(report)/map.tsx");
const ar = read("src/lib/alertRadius.ts");
ok(/ALERT_CIRCLE_METRIC = \[1000, 2000, 3000, 5000\]/.test(ar) && /ALERT_CIRCLE_IMPERIAL = \[805, 1609, 3219, 4828\]/.test(ar) && /ALERT_CIRCLE_OPTIONS = alertCircleOptions\(IMPERIAL\)/.test(map), "1, 2, 3, 5 km or ½, 1, 2, 3 miles");
ok(/ALERT_ROUTE_METRIC = \[250, 500, 1000, 2000\]/.test(ar) && /ALERT_ROUTE_IMPERIAL = \[402, 805, 1609\]/.test(ar) && /ALERT_ROUTE_OPTIONS = alertRouteOptions\(IMPERIAL\)/.test(map), "routes");
ok(/result\.quote\.recipients\.capped/.test(read("app/geo-alert-create.tsx")), "capped text before purchase");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"]) ok(read(f).includes('"areaAlertCreate.recipients.capped":'), `${f} capped text`);

// T1.9DU
const hb = read("server/lib/helperBonus.js");
ok(/localizedPair\(`bonus\.awarded\.bodyHeld\.\$\{event\}`, \{ days: holdDays \}\)/.test(hb) && !/Object\.fromEntries\(\s*Object\.entries\(localizedPair\(`bonus\.awarded\.body/.test(hb), "bonus body keeps its key");
for (const l of ["no", "en"]) {
  const j = JSON.parse(read(`server/locales/${l}.json`));
  for (const ev of ["FOUND_REGISTERED", "SIGHTING_USEFUL", "MATCH_CONFIRMED", "SIGHTING_RESOLVED", "RETURN_CONFIRMED"])
    ok(/\{\{days\}\}/.test(j[`bonus.awarded.bodyHeld.${ev}`] || ""), `${l} bodyHeld.${ev}`);
}
const dr = require(path.join(root, "server/lib/dailyReport.js"));
ok(dr.reportDue(Date.parse("2026-12-11T06:05:00Z"), null) && !dr.reportDue(Date.parse("2026-12-11T13:00:00Z"), null), "morning report only from 07:00 to 08:00");
ok(/\.channel\(`my-cases-activity-\$\{user\.id\}-\$\{Date\.now\(\)\}/.test(read("app/my-reports.tsx")), "a channel of its own per screen");

// T1.9DV: a second register of the same Live Activity updates instead of failing.
const live = read("server/routes/liveActivities.js");
ok(/String\(ins\.error\.code\) === "23505"/.test(live) && /\.eq\("activity_id", activityId\)\.eq\("user_id", req\.user\.id\)/.test(live), "duplicate register is an update");

console.log(`OK: T1.9DT/DU area-alert cap and fixes ${n} checks`);
