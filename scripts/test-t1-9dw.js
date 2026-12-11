// scripts/test-t1-9dw.js
// T1.9DW: area alerts and matching give animals more room: a dog 3 km, other animals 2 km, a cat
// 1 km; things start at the case's own area, at least 1 km.
//   node .\scripts\test-t1-9dw.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

const ar = requireTs(path.join(root, "src/lib/alertRadius.ts"));
const pets = (k) => ({ category: "PETS", subcategoryKey: k });
eq([ar.alertStartRadius(pets("DOG"), false), ar.alertStartRadius(pets("CAT"), false), ar.alertStartRadius(pets("BIRD"), false), ar.alertStartRadius({ category: "CLOTHING", subcategoryKey: "GLOVES" }, false)], [3000, 1000, 2000, 1000], "km");
eq([ar.alertStartRadius(pets("DOG"), true), ar.alertStartRadius(pets("CAT"), true), ar.alertStartRadius(pets("RABBIT"), true), ar.alertStartRadius(null, true)], [3219, 805, 1609, 805], "miles");
eq(ar.alertStartRadius(pets("PET_LEASH"), false), 1000, "a leash is a thing");
eq([ar.snapUp(250, ar.ALERT_CIRCLE_METRIC), ar.snapUp(1500, ar.ALERT_CIRCLE_METRIC), ar.snapUp(9000, ar.ALERT_CIRCLE_METRIC)], [1000, 2000, 5000], "snap up to a choice");

const store = requireTs(path.join(root, "src/lib/alertPlacesStore.ts"), { "../contexts/ReportDraftContext": {} });
const circle = (r) => [{ kind: "CIRCLE", radiusMeters: r, points: [{ latitude: 59.9, longitude: 10.7 }] }];
eq(store.startPlaces(circle(250), 59.9, 10.7, { category: "CLOTHING", subcategoryKey: "GLOVES" }, false)[0].radiusMeters, 1000, "small item area grows to 1 km");
eq(store.startPlaces(circle(5000), 59.9, 10.7, pets("CAT"), false)[0].radiusMeters, 5000, "a larger drawn area stays");
eq(store.startPlaces(circle(500), 59.9, 10.7, pets("DOG"), false)[0].radiusMeters, 3000, "a dog starts at 3 km");
eq(store.startPlaces([], 59.9, 10.7, pets("DOG"), true)[0].radiusMeters, 3219, "only a pin: a dog starts at 2 miles");
eq(store.startPlaces([], 59.9, 10.7, null, false)[0].radiusMeters, 1000, "only a pin: a thing starts at 1 km");
ok(/subcategoryKey: j\?\.report\?\.subcategory_key/.test(read("app/geo-alert-create.tsx")), "the alert knows what is lost");

const mig = read("supabase/migrations/20261211140000_t1_9dw_animal_match_area.sql");
ok(/create or replace function public\.animal_match_radius_m\(p_category text, p_subcategory text\)/.test(mig) && /= 'DOG' then 3000/.test(mig) && /= 'CAT' then 1000/.test(mig) && /then 2000/.test(mig), "animal radii in the database");
ok((mig.match(/public\.animal_match_radius_m\(case when r\.type='LOST' then r\.category else o\.category end/g) || []).length === 2, "used in the search and the final check");
ok((mig.match(/case when public\.report_has_long_term_watch\(case when r\.type='LOST' then r\.id else o\.id end\) then 1000 else 0 end/g) || []).length === 2, "historic minimum kept");
ok(/o\.user_id<>r\.user_id/.test(mig) && /score>=case when lost_long_term then least\(p_min_score,55\) else p_min_score end/.test(mig), "rest of T1.9DI kept");
ok(/create or replace function public\.refresh_matches_for_report\(p_report_id uuid, p_candidate_limit integer default 50, p_max_distance_m integer default 3000, p_max_age_days integer default 30, p_min_score integer default 65, p_time_buffer_hours integer default 48\)/.test(mig), "same signature");
ok(/upper\(coalesce\(category, ''\)\) = 'PETS'/.test(mig) && /exception when others/.test(mig), "lost animals matched again, safely");

console.log(`OK: T1.9DW animal area ${n} checks`);
