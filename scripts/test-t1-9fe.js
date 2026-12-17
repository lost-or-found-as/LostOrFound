// scripts/test-t1-9fe.js
// T1.9FE: an area alert with several places explains why it reached you (your area, a small map
// with rounded places, the address marked as where the case was registered), and a solved case
// gives confetti to both sides once per case on the phone.
//   node .\scripts\test-t1-9fe.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const sql = read("supabase/migrations/20261217230000_t1_9fe_area_alert_viewer_places.sql");
ok(/create or replace function public\.geo_alert_viewer_places\(p_campaign_id uuid, p_user_id uuid\)/.test(sql), "function");
ok(/st_dwithin\(w\.boundary, s\.g, s\.r\)/.test(sql) && /st_dwithin\(w\.center, s\.g, w\.radius_m \+ s\.r\)/.test(sql), "same rule as the recipients");
ok(/revoke all on function public\.geo_alert_viewer_places\(uuid, uuid\) from public, anon, authenticated;/.test(sql) && /to service_role;/.test(sql), "server only");
ok(/set search_path = public, extensions/.test(sql), "search path");

const server = read("server/routes/geoAlertDelivery.js");
ok(/const center = roundedPoint\(r\.center_lat, r\.center_lng\);/.test(server), "places are rounded before they leave the server");
ok(/radiusM: reach \+ ROUNDING_MARGIN_M/.test(server), "circle covers the rounding");
ok(/return res\.json\(\{ ok: true, campaign, mapCenter, photos, why, recipientStatus/.test(server) && /\.catch\(\(e\) => \{/.test(server), "why in the view, a failure leaves it out");
ok(!/center_lat[^)]*\)\s*,\s*\n?\s*center_lng/.test(server.replace(/roundedPoint\(r\.center_lat, r\.center_lng\)/, "")), "no exact middle sent");

const why = read("src/ui/AreaAlertWhy.tsx");
ok(/if \(places\.length < 2\) return null;/.test(why), "only for several places");
ok(/<MapView userInterfaceStyle="light" mapType=\{APP_MAP_TYPE\}/.test(why) && /scrollEnabled=\{false\}/.test(why), "small fixed map");
ok(/areaAlert\.why\.hitHere/.test(why) && /areaAlert\.why\.hitArea/.test(why), "names your area or where you are");
const screen = read("app/area-alert/[id].tsx");
ok(/<AreaAlertWhy why=\{data\?\.why\} \/>/.test(screen) && /t\("areaAlert\.registeredAt", \{ place: report\.location_label \}\)/.test(screen), "screen uses it");

const cele = read("src/ui/SolvedCelebration.tsx");
ok(/animal \? pawConfettiKey\(caseId\) : solvedConfettiKey\(caseId\)/.test(cele), "once per case, paws keep the old key");
const detail = read("app/report-details/[id].tsx");
ok(/<SolvedCelebration caseId=\{solved \? String\(r\.id\) : null\} animal=\{animal\} \/>/.test(detail) && !/PawCelebration/.test(detail), "owner gets it for every solved case");
const chat = read("app/chat/[matchId].tsx");
ok(/<SolvedCelebration caseId=\{String\(itemReport\.id\)\}/.test(chat), "helper gets it in the conversation");
ok(/solvedConfettiKey = \(reportId: string\) => `lof\.egg\.solvedConfetti\.\$\{reportId\}`/.test(read("src/lib/easterEggs.ts")), "key");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
for (const k of ["areaAlert.registeredAt", "areaAlert.why.hitArea", "areaAlert.why.hitHere", "areaAlert.why.places", "areaAlert.why.legend", "areaAlert.why.mapLabel"]) {
  ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `text ${k}`);
}

console.log(`OK: T1.9FE ${n} checks`);
