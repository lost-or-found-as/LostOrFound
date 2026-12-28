"use strict";
// T1.9GM: held photos for the admin. The automatic check (imageModeration.js) still decides on its
// own; this only lets the admin correct it. RELEASE shows the photo to others (status OK), KEEP
// leaves it hidden. Both mark the photo as reviewed, so it leaves the list.
const { splitImagePath } = require("./reportThumbnails");

const LIST_LIMIT = 100;
const PHOTO_TTL_SECONDS = 3600;
const ACTIONS = Object.freeze({ RELEASE: "RELEASED", KEEP: "KEPT" });
const HELD_FIELDS =
  "id,report_id,path,created_by,moderation_reason,moderation_checked_at,created_at," +
  "reports(id,type,title,category,subcategory_key,subcategory_custom,deleted_at)";

/** "release" | "keep" → "RELEASED" | "KEPT"; anything else → null. */
function decisionFor(action) {
  return ACTIONS[String(action || "").trim().toUpperCase()] || null;
}

/** The row update for a decision. Only a release changes what others see. */
function decisionUpdate(decision, adminId, now = Date.now()) {
  const row = { admin_decision: decision, admin_reviewed_at: new Date(now).toISOString(), admin_reviewed_by: adminId || null };
  if (decision === ACTIONS.RELEASE) row.moderation_status = "OK";
  return row;
}

/** Rows for the app. Photos of deleted cases are left out. No owner id leaves the server. */
function shapeHeld(rows, urls) {
  return (rows || [])
    .filter((r) => r && r.id && r.reports && !r.reports.deleted_at)
    .map((r) => ({
      id: String(r.id),
      reportId: String(r.report_id),
      reason: r.moderation_reason || "OTHER",
      heldAt: r.moderation_checked_at || r.created_at || null,
      report: {
        type: r.reports.type || null,
        title: r.reports.title || null,
        category: r.reports.category || null,
        subcategory_key: r.reports.subcategory_key || null,
        subcategory_custom: r.reports.subcategory_custom || null,
      },
      photoUrl: urls?.get(String(r.id)) || null,
    }));
}

async function signedUrls(supa, rows) {
  const urls = new Map();
  for (const r of rows || []) {
    const split = splitImagePath(r.path);
    if (!split) continue;
    try {
      const { data } = await supa.storage.from(split.bucket).createSignedUrl(split.objectPath, PHOTO_TTL_SECONDS);
      if (data?.signedUrl) urls.set(String(r.id), data.signedUrl);
    } catch {}
  }
  return urls;
}

/** Held photos the admin has not looked at, newest first. */
async function listHeld(supa) {
  const { data, error } = await supa.from("report_images").select(HELD_FIELDS)
    .eq("moderation_status", "HELD").is("admin_reviewed_at", null)
    .order("moderation_checked_at", { ascending: false }).limit(LIST_LIMIT);
  if (error) throw error;
  return shapeHeld(data, await signedUrls(supa, data));
}

/** Applies a decision. { error } when the action is unknown or the photo is no longer waiting. */
async function decideHeld(supa, id, action, adminId, now = Date.now()) {
  const decision = decisionFor(action);
  if (!decision) return { error: "HELD_PHOTO_BAD_ACTION" };
  const { data, error } = await supa.from("report_images").update(decisionUpdate(decision, adminId, now))
    .eq("id", id).eq("moderation_status", "HELD").is("admin_reviewed_at", null)
    .select("id,report_id,created_by").maybeSingle();
  if (error) throw error;
  if (!data) return { error: "HELD_PHOTO_NOT_FOUND" };
  return { decision, row: data };
}

module.exports = { LIST_LIMIT, ACTIONS, decisionFor, decisionUpdate, shapeHeld, listHeld, decideHeld };
