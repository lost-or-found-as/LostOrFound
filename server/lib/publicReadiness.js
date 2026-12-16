"use strict";
// T1.9ER: before a case reaches strangers (area alert, «Synlig i nærheten») every photo must have
// passed the check: none waiting, none held. While such a campaign is live, the photos, title and
// category are locked, so what people were alerted about cannot be swapped afterwards. The
// description can still be corrected (its text is checked again).
const { splitImagePath } = require("./reportThumbnails");

/** Fields that cannot change while an area alert or «Synlig i nærheten» is live. */
const LOCKED_FIELDS = Object.freeze(["title", "category", "subcategory_key", "subcategory_custom"]);
const HELD_URL_TTL_SECONDS = 60 * 30;

function checkEnabled(env = process.env) {
  return String(env.IMAGE_ANALYSIS_ENABLED || "").toLowerCase() === "true" && !!String(env.ANTHROPIC_API_KEY || "").trim();
}

/** rows: report_images rows -> { pending: [path], held: [{ path, reason }] }. Unchecked photos only
 *  wait while the check is on (with it off, nothing would ever check them). */
function photoGate(rows, { env = process.env } = {}) {
  const strict = checkEnabled(env);
  const pending = [];
  const held = [];
  for (const r of rows || []) {
    if (!r?.path) continue;
    const status = String(r.moderation_status || "").toUpperCase();
    if (status === "HELD") held.push({ path: r.path, reason: String(r.moderation_reason || "OTHER").toUpperCase() });
    else if (!status && strict) pending.push(r.path);
  }
  return { pending, held };
}

/** The latest end of a live ACTIVE campaign (area alert or visibility), or null. */
function liveCampaignUntil(campaigns, now = Date.now()) {
  const live = (campaigns || [])
    .filter((c) => String(c?.status || "").toUpperCase() === "ACTIVE" && Date.parse(c?.ends_at || "") > now)
    .map((c) => c.ends_at)
    .sort();
  return live.length ? live[live.length - 1] : null;
}

/** Keys of a patch that the lock forbids (only those that really change). */
function lockedChanges(existing, patch) {
  return LOCKED_FIELDS.filter((k) => k in (patch || {}) && String(patch[k] ?? "") !== String(existing?.[k] ?? ""));
}

async function loadImages(supa, reportId) {
  const { data, error } = await supa.from("report_images").select("path,moderation_status,moderation_reason").eq("report_id", reportId);
  if (error) throw error;
  return data || [];
}

async function loadLockedUntil(supa, reportId, now = Date.now()) {
  const { data, error } = await supa.from("geo_alert_campaigns").select("status,ends_at").eq("report_id", reportId).eq("status", "ACTIVE");
  if (error) throw error;
  return liveCampaignUntil(data, now);
}

/** Photo gate for a case, with short-lived links so the owner sees which photo was held. */
async function photoReadiness(supa, reportId, { env = process.env } = {}) {
  const gate = photoGate(await loadImages(supa, reportId), { env });
  for (const h of gate.held) {
    const split = splitImagePath(h.path);
    h.url = null;
    if (!split) continue;
    try {
      const { data } = await supa.storage.from(split.bucket).createSignedUrl(split.objectPath, HELD_URL_TTL_SECONDS);
      h.url = data?.signedUrl || null;
    } catch {
      // The owner still gets the choice without the small picture.
    }
  }
  return gate;
}

/** T1.9EV: signed links to the photos strangers may see (checked and not held), in order. */
async function publicPhotoUrls(supa, reportId, { env = process.env, limit = 5, ttlSeconds = 60 * 60 } = {}) {
  const { data, error } = await supa.from("report_images").select("path,sort_order,id,moderation_status").eq("report_id", reportId).order("sort_order", { ascending: true }).order("id", { ascending: true });
  if (error) throw error;
  const strict = checkEnabled(env);
  const visible = (data || []).filter((r) => {
    const status = String(r.moderation_status || "").toUpperCase();
    return r.path && status !== "HELD" && !(strict && !status);
  }).slice(0, limit);
  const urls = [];
  for (const r of visible) {
    const split = splitImagePath(r.path);
    if (!split) continue;
    try {
      const { data: signed } = await supa.storage.from(split.bucket).createSignedUrl(split.objectPath, ttlSeconds);
      if (signed?.signedUrl) urls.push(signed.signedUrl);
    } catch {
      // A photo that cannot be signed is left out; the rest still show.
    }
  }
  return urls;
}

module.exports = { publicPhotoUrls, LOCKED_FIELDS, checkEnabled, photoGate, liveCampaignUntil, lockedChanges, loadImages, loadLockedUntil, photoReadiness };
