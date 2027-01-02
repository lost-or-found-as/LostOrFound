"use strict";
// T1.9HA: removes all test cases once, right before the public launch (after 1.0.1 is approved,
// before it is released). Accounts and their setup stay. Used by server/scripts/launch-cleanup.js.
// Every table in the database is in exactly one of the two lists below; test-t1-9ha.js fails when
// a new table is in neither, so that somebody decides what happens to it.

// Emptied completely, in this order: a row that blocks another one (on delete restrict) goes first.
// The second value is a column that is never null (the API needs a filter on every delete).
const DELETE_TABLES = Object.freeze([
  ["notifications", "id"],
  ["push_delivery_log", "id"],
  ["helper_bonus_ledger", "id"],
  ["chat_reports", "id"],
  ["content_reports", "id"],
  ["user_blocks", "blocker_id"],
  ["control_questions", "id"],
  ["handover_codes", "context_id"],
  ["resolution_proposals", "id"],
  ["thank_you_cards", "id"],
  ["match_claims", "id"],
  ["payments", "id"],
  ["tag_messages", "id"],
  ["tag_threads", "id"],
  ["organization_inbox_reads", "match_id"],
  ["organization_message_authors", "message_id"],
  ["conversation_reads", "conversation_id"],
  ["messages", "id"],
  ["conversations", "id"],
  ["observation_messages", "id"],
  ["observation_conversations", "id"],
  ["area_alert_observations", "id"],
  ["geo_alert_recipients", "id"],
  ["geo_alert_campaigns", "id"],
  ["long_term_watches", "id"],
  ["report_entitlements", "id"],
  ["report_orders", "id"],
  ["matches", "id"],
  ["live_activity_tokens", "id"],
  ["report_owner_sightings", "id"],
  ["report_daily_stats", "report_id"],
  ["report_edits", "id"],
  ["report_identifiers", "report_id"],
  ["report_images", "id"],
  ["report_creation_events", "id"],
  ["funnel_daily", "day"],
  ["reports", "id"],
]);

const KEEP_TABLES = Object.freeze([
  // Accounts and their setup.
  "profiles",
  "account_suspensions",
  "apple_sign_in_tokens",
  "notification_watch_areas",
  "push_installations",
  "push_preferences",
  "pets",
  "pet_photos",
  "item_tags",
  // Organizations.
  "organizations",
  "organization_members",
  "organization_invites",
  // Products, feedback and logs.
  "product_catalog",
  "app_feedback",
  "admin_access_audit",
  "image_analyses",
  "payment_webhook_events",
  "report_lifecycle_baselines",
  "report_lifecycle_runs",
  "report_retention_events",
  // Not used by the app any more.
  "items",
]);

const REPORT_FOLDER = "reports";
const LIST_PAGE = 1000;
const REMOVE_BATCH = 100;

class CleanupError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

/** Project ref from "https://<ref>.supabase.co", or null. */
function projectRef(url) {
  const m = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(String(url || "").trim());
  return m ? m[1] : null;
}

/** Money was paid outside the test environment. Such an order is bookkeeping and stops the run. */
function isRealPurchase(order) {
  if (Number(order?.amount_ore || 0) <= 0) return false;
  if (order.price_snapshot?.sandbox === true) return false;
  if (String(order.provider || "").toUpperCase() === "TEST") return false;
  // A test activation keeps the provider of the order, but gets a transaction id of its own.
  if (String(order.provider_transaction_id || "").startsWith("test_")) return false;
  return !!order.paid_at || !!order.provider_transaction_id || !!order.refunded_at;
}

/** Local calendar date in Norway, "YYYY-MM-DD". */
function osloDate(now = Date.now()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date(now));
}

/** Checks the options of a real run. Throws CleanupError. */
function checkOptions({ url, ref, before, backup, confirm }, now = Date.now()) {
  const actual = projectRef(url);
  if (!actual) throw new CleanupError("SUPABASE_URL_INVALID");
  if (!ref || ref !== actual) throw new CleanupError("PROJECT_MISMATCH", `--ref is ${ref || "missing"}, the address is ${actual}`);
  const limit = Date.parse(before || "");
  if (!Number.isFinite(limit)) throw new CleanupError("BEFORE_REQUIRED", "give --before with the time the last test case was made");
  if (limit > now) throw new CleanupError("BEFORE_IN_FUTURE");
  if (confirm && backup !== osloDate(now)) throw new CleanupError("BACKUP_REQUIRED", `give --backup ${osloDate(now)} when today's backup is taken`);
  return { ref: actual, before: new Date(limit).toISOString() };
}

// Not a HEAD request: its answer has no body, so the reason for an error would be lost.
async function exactCount(query, label) {
  const { count, error, status } = await query.limit(1);
  if (status === 401) throw new CleanupError("KEY_REJECTED", "the key does not belong to this project, or is switched off");
  if (error) throw new CleanupError("COUNT_FAILED", `${label}: ${[status, error.code, error.message, error.hint].filter(Boolean).join(" | ") || "no message"}`);
  // A missing count must never pass for an empty table.
  if (!Number.isInteger(count)) throw new CleanupError("COUNT_FAILED", `${label}: no count`);
  return count;
}

const countRows = (supa, table, column) => exactCount(supa.from(table).select(column, { count: "exact" }), table);

async function allRows(supa, table, columns) {
  const rows = [];
  for (let from = 0; ; from += LIST_PAGE) {
    const { data, error } = await supa.from(table).select(columns).order("id").range(from, from + LIST_PAGE - 1);
    if (error) throw new CleanupError("READ_FAILED", `${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < LIST_PAGE) return rows;
  }
}

/** All files below a folder. An entry without an id is a folder. */
async function listFiles(store, folder) {
  const files = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await store.list(folder, { limit: LIST_PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new CleanupError("LIST_FAILED", `${folder}: ${error.message}`);
    for (const entry of data || []) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) files.push(path);
      else files.push(...(await listFiles(store, path)));
    }
    if (!data || data.length < LIST_PAGE) return files;
  }
}

/** Reads everything, changes nothing. */
async function inspect(supa, { bucket, before }) {
  const remove = {};
  for (const [table, column] of DELETE_TABLES) remove[table] = await countRows(supa, table, column);
  const keep = {};
  for (const table of KEEP_TABLES) keep[table] = await countRows(supa, table, "*");

  const orders = await allRows(supa, "report_orders", "id,amount_ore,provider,provider_transaction_id,paid_at,refunded_at,price_snapshot");
  const realPurchases = orders.filter(isRealPurchase).map((o) => o.id);

  const newerReports = await exactCount(supa.from("reports").select("id", { count: "exact" }).gte("created_at", before), "reports after --before");

  const files = await listFiles(supa.storage.from(bucket), REPORT_FOLDER);
  return { remove, keep, realPurchases, newerReports, files };
}

/** Why a real run must not start, as codes. Empty when it may. */
function blockers(found) {
  const list = [];
  if (found.realPurchases.length) list.push(`REAL_PURCHASES: ${found.realPurchases.length}`);
  if (found.newerReports) list.push(`CASES_AFTER_LIMIT: ${found.newerReports}`);
  return list;
}

/**
 * Deletes. Rows first, files after: a run that stops halfway can be started again, and finds the
 * files that are left by looking in the folder. Returns what was removed.
 */
async function execute(supa, { bucket, before, log = console }) {
  const found = await inspect(supa, { bucket, before });
  const stop = blockers(found);
  if (stop.length) throw new CleanupError("REFUSED", stop.join(", "));

  const removed = {};
  for (const [table, column] of DELETE_TABLES) {
    const { count, error } = await supa.from(table).delete({ count: "exact" }).not(column, "is", null);
    if (error) throw new CleanupError("DELETE_FAILED", `${table}: ${error.message}`);
    removed[table] = count || 0;
    log.log(`deleted ${table}: ${removed[table]}`);
  }

  const store = supa.storage.from(bucket);
  let files = 0;
  for (let i = 0; i < found.files.length; i += REMOVE_BATCH) {
    const batch = found.files.slice(i, i + REMOVE_BATCH);
    const { error } = await store.remove(batch);
    if (error) throw new CleanupError("FILES_FAILED", error.message);
    files += batch.length;
  }
  log.log(`deleted photo files: ${files}`);

  // Look again: nothing of the first list is left, nothing of the second list is gone.
  const after = await inspect(supa, { bucket, before });
  const left = Object.entries(after.remove).filter(([, n]) => n > 0).map(([t, n]) => `${t} ${n}`);
  if (after.files.length) left.push(`photo files ${after.files.length}`);
  const lost = Object.entries(found.keep).filter(([t, n]) => after.keep[t] < n).map(([t, n]) => `${t} ${n} -> ${after.keep[t]}`);
  return { removed, files, left, lost };
}

module.exports = {
  DELETE_TABLES,
  KEEP_TABLES,
  CleanupError,
  projectRef,
  isRealPurchase,
  osloDate,
  checkOptions,
  listFiles,
  inspect,
  blockers,
  execute,
};
