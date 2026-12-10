// scripts/test-t1-9di.js
// T1.9DI: historic lost cases match within at least 1 km and from score 55; radius check uses the same tolerance.
//   node .\scripts\test-t1-9di.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const mig = read("supabase/migrations/20261210100000_t1_9di_historic_match_area.sql");
ok(/create or replace function public\.refresh_matches_for_report\(p_report_id uuid, p_candidate_limit integer default 50, p_max_distance_m integer default 3000, p_max_age_days integer default 30, p_min_score integer default 65, p_time_buffer_hours integer default 48\)/.test(mig), "same signature, no overload");
ok(/set search_path = public, extensions/.test(mig), "search_path pinned");
ok(/o\.user_id<>r\.user_id/.test(mig), "own cases never match");
ok((mig.match(/greatest\(least\(p_max_distance_m,coalesce\(/g) || []).length === 2, "long-term minimum radius in search and final check");
ok((mig.match(/,1000\) else least\(p_max_distance_m/g) || []).length === 2, "1000 m minimum for long-term");
ok(/end within_search_area/.test(mig) && /\) end\)\+150\)\n      end within_search_area/.test(mig), "final check has +150 tolerance");
ok(/score>=case when lost_long_term then least\(p_min_score,55\) else p_min_score end/.test(mig), "lower threshold for long-term");
ok(/public\.report_has_long_term_watch\(id\)/.test(mig) && /exception when others/.test(mig), "active long-term cases are matched again, safely");
ok(!/^\s*(select|update|delete)\b[^;]*from public\.reports l\b/m.test(mig), "no diagnostic SQL");

console.log(`OK: T1.9DI historic match area ${n} checks`);
