#!/usr/bin/env node
"use strict";
// T1.9HA: removes all test cases before the public launch. Accounts, alert areas, pets, tags,
// organizations, products and feedback stay (see server/lib/launchCleanup.js for the lists).
// Run from the repository folder with the database's URL and service key in the environment
// (set for this run only, as for delete-account.js):
//   node server/scripts/launch-cleanup.js --ref <project> --before 2027-01-31T12:00:00Z             (dry run)
//   node server/scripts/launch-cleanup.js --ref <project> --before ... --backup 2027-01-31 --confirm (deletes)
// Refuses to delete when a real purchase exists, or a case newer than --before.
const readline = require("readline/promises");
const { createClient } = require("@supabase/supabase-js");
const { checkOptions, inspect, blockers, execute } = require("../lib/launchCleanup");

const KNOWN = { lxctyscebfwgzdbpeury: "STAGING", kidcobjojqcwbtntkxbp: "PRODUCTION" };

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function table(title, counts) {
  console.log(`\n${title}`);
  for (const [name, n] of Object.entries(counts)) console.log(`  ${String(n).padStart(7)}  ${name}`);
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE;
  const confirm = process.argv.includes("--confirm");
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE must be set");
  const { ref, before } = checkOptions({ url, ref: arg("ref"), before: arg("before"), backup: arg("backup"), confirm });
  const name = KNOWN[ref];
  if (!name) throw new Error(`UNKNOWN_PROJECT: ${ref}`);

  const bucket = process.env.BUCKET_REPORT_IMAGES || "report-images";
  const supa = createClient(url, key, { auth: { persistSession: false } });
  console.log(`DATABASE: ${name} (${ref}), cases made before ${before}`);

  const found = await inspect(supa, { bucket, before });
  table("DELETED (rows today)", found.remove);
  console.log(`  ${String(found.files.length).padStart(7)}  photo files in ${bucket}/reports`);
  table("KEPT (rows today)", found.keep);
  const stop = blockers(found);
  console.log(stop.length ? `\nSTOP: ${stop.join(", ")}` : "\nOK: no real purchases, no cases after the limit");

  if (!confirm) {
    console.log("DRY_RUN: nothing deleted.");
    return;
  }
  if (stop.length) {
    process.exitCode = 2;
    return;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nThis cannot be undone. Type DELETE ${name} to go on: `);
  rl.close();
  if (answer.trim() !== `DELETE ${name}`) {
    console.log("CANCELLED: nothing deleted.");
    return;
  }

  const result = await execute(supa, { bucket, before, log: console });
  const { error: auditError } = await supa.from("admin_access_audit").insert({
    admin_user_id: null,
    action: "LAUNCH_CLEANUP",
    entity_type: "database",
    entity_id: null,
    reason: "Test cases removed before the public launch",
    metadata: { removed: result.removed, files: result.files },
  });
  if (auditError) console.warn(`WARNING: the audit log row was not saved: ${auditError.message}`);
  if (result.left.length || result.lost.length) {
    console.error(`CHECK_FAILED: left: ${result.left.join(", ") || "none"}; lost: ${result.lost.join(", ") || "none"}`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nOK: ${name} is cleaned. ${result.removed.reports} cases and ${result.files} photo files deleted.`);
}

main().catch((e) => {
  console.error("CLEANUP_FAILED:", e?.message || String(e));
  process.exitCode = 1;
});
