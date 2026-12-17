// scripts/test-t1-9ff.js
// T1.9FF: no regex repetition count above 255 in a migration that is still in force (Postgres
// rejects it at run time, 2201B). The live activity token check is written without one.
//   node .\scripts\test-t1-9ff.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const dir = path.join(root, "supabase", "migrations");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const fixed = fs.readFileSync(path.join(dir, "20261217233000_t1_9ff_live_token_check.sql"), "utf8");
ok(/drop constraint if exists live_activity_tokens_token_check/.test(fixed), "repeatable");
ok(/push_token ~ '\^\[0-9a-fA-F\]\+\$' and char_length\(push_token\) between 16 and 400/.test(fixed), "same rule without a long repetition");

// Any SQL regex with a count above 255, in files after the T1.9BT one, would fail the same way.
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql") && f > "20261125100000_t1_9bt_live_activities.sql");
for (const f of files) {
  const sql = fs.readFileSync(path.join(dir, f), "utf8").replace(/^\s*--.*$/gm, "");
  const counts = [...sql.matchAll(/~\*?\s*'[^']*\{(\d+)(?:,(\d+))?\}[^']*'/g)].flatMap((m) => [Number(m[1]), Number(m[2] || 0)]);
  ok(counts.every((c) => c <= 255), `no repetition above 255 in ${f}`);
}

console.log(`OK: T1.9FF ${n} checks`);
