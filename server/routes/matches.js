const { awardSafely, bonusEnabled, helperStatus } = require("../lib/helperBonus");
const { dropHeldImages } = require("../lib/imageModeration");
const photoSimilarity = require("../lib/photoSimilarity");
// server/routes/matches.js
// Matches API:
// - GET /matches?reportId=... retrieves matches for a report.
// - GET /matches/:id retrieves one match.
// - POST /matches/:id/status updates match status.
//
// Policies:
// - 3A: Only the LOST report owner can confirm a match. The FOUND side cannot initiate contact.
// - B2a: Notify the other party when a match is confirmed.
// - B safety rule: Use an hourly buffer to hide chronologically impossible matches.
"use strict";

const express = require("express");
const router = express.Router();

const supaModule = require("../supabaseClient");
const supaAdmin =
  supaModule?.supaAdmin ||
  supaModule?.supabaseAdmin ||
  supaModule?.admin ||
  supaModule?.client ||
  supaModule;

const authModule = require("../mw/auth");
const requireUser = authModule?.requireUser || authModule;
const { notifyUser } = require("../lib/userNotify");
const { localizedPair } = require("../lib/messages");
const { redactCustodyForViewer } = require("../lib/reportCustody");
const { custodyLocked } = require("../lib/trust");
const { checkLimit, limitResponse } = require("../lib/rateLimits");
const { isChatClosed } = require("../lib/chatSafetyStore");
const claims = require("../lib/matchClaims");
const { notifyAdminsClaim } = require("../lib/adminAlert");

if (!supaAdmin || typeof supaAdmin.from !== "function") {
  throw new Error(
    "Supabase admin client is not initialized correctly: supaAdmin.from is not a function.",
  );
}

// Configuration: API time buffer in hours, default 48. Can be set in the server environment.
// The Supabase matching engine should use the same p_time_buffer_hours value.
const MATCH_TIME_BUFFER_HOURS = (() => {
  const raw = process.env.MATCH_TIME_BUFFER_HOURS;
  const n = Number.parseInt(String(raw ?? "48"), 10);
  if (!Number.isFinite(n)) return 48;
  return Math.max(0, Math.min(24 * 30, n)); // Clamp to 0 through 30 days.
})();

function isAllowedStatus(s) {
  return s === "SEEN" || s === "DISMISSED" || s === "CONFIRMED";
}

const MATCH_SELECT = `
     id, score, status, reasons, created_at,
     photo_similarity, photo_similarity_checked_at, photo_similarity_attempts,
     lost:lost_id (
       id, user_id, type, category, subcategory_key, title, description, color, secondary_color, brand, item_size,
       occurred_at, created_at, lat, lng, location_label,
       radius_m, search_radius_m, area_radius_m, location_radius_m,
       status, visible_until, closed_at, archived_at,
       reward_ore, reward_currency, custody, custody_place,
       report_images ( id, path, sort_order, created_at, moderation_status )
     ),
     found:found_id (
       id, user_id, type, category, subcategory_key, title, description, color, secondary_color, brand, item_size,
       occurred_at, created_at, lat, lng, location_label,
       radius_m, search_radius_m, area_radius_m, location_radius_m,
       status, visible_until, closed_at, archived_at,
       reward_ore, reward_currency, custody, custody_place,
       report_images ( id, path, sort_order, created_at, moderation_status )
     )
    `;

// Adjusted time rule:
// LOST.occurred_at is when the user believes the item was lost.
// FOUND.occurred_at is the last-seen time, not the reported find time.
// Therefore this guard uses FOUND.created_at, the report submission time.
// Hard stop when the LOST time exceeds the FOUND submission time plus the buffer.
function isTimeCompatible(lost, found) {
  try {
    const bufferMs = MATCH_TIME_BUFFER_HOURS * 60 * 60 * 1000;
    const lostWhen = Date.parse(lost?.occurred_at || lost?.created_at || "");
    const foundReported = Date.parse(found?.created_at || "");
    // Do not block when the available data is insufficient.
    if (!Number.isFinite(lostWhen) || !Number.isFinite(foundReported))
      return true;
    return lostWhen <= foundReported + bufferMs;
  } catch {
    return true;
  }
}

function toNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function reportRadiusMeters(rep) {
  const candidates = [
    rep?.radius_m,
    rep?.search_radius_m,
    rep?.area_radius_m,
    rep?.location_radius_m,
    rep?.search_radius,
    rep?.radius,
    rep?.area_radius,
    rep?.location_radius,
  ];
  for (const raw of candidates) {
    const n = toNumber(raw);
    if (n != null && n > 0) return n;
  }
  return null;
}

function isActiveReport(rep) {
  if (!rep) return false;
  if (rep.status && rep.status !== "ACTIVE") return false;
  if (rep.closed_at || rep.archived_at) return false;
  if (rep.visible_until && Date.parse(rep.visible_until) <= Date.now())
    return false;
  return true;
}
// T1.9BO: an own case that ran out (not closed, archived or deleted) can preview matches.
function isPreviewOwnReport(rep) {
  if (!rep || rep.closed_at || rep.archived_at || rep.deleted_at) return false;
  const status = String(rep.status || "").toUpperCase();
  if (status === "CLOSED" || status === "ARCHIVED") return false;
  return !isActiveReport(rep);
}

/** "full" (both cases active), "preview" (own case expired, other active) or null. */
function matchAccess(match, userId) {
  const lost = match?.lost;
  const found = match?.found;
  if (!lost || !found) return null;
  if (isActiveReport(lost) && isActiveReport(found)) return "full";
  const own = lost.user_id === userId ? lost : found.user_id === userId ? found : null;
  const other = own === lost ? found : lost;
  // A match confirmed before the case ran out keeps its full view (the parties already talk).
  if (own && isPreviewOwnReport(own) && isActiveReport(other)) return String(match.status || "").toUpperCase() === "CONFIRMED" ? "full" : "preview";
  return null;
}

/** Preview: no text, exact place or hand-in details from the other side. */
function previewMatchForViewer(match, userId) {
  const otherKey = match?.lost?.user_id === userId ? "found" : "lost";
  const other = match?.[otherKey];
  if (!other) return match;
  return {
    ...match,
    preview_only: true,
    [otherKey]: { ...other, title: null, description: null, location_label: null, lat: null, lng: null, custody_place: null },
  };
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function upsertReason(reasons, key, value) {
  const list = Array.isArray(reasons) ? reasons.slice() : [];
  const idx = list.findIndex((r) => r && r.k === key);
  const entry = { k: key, v: value };
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);
  return list;
}

// Enrich matches with area and radius information for the frontend:
// - distance_m when missing
// - within_radius
// - outside_radius_m
function enrichMatchAreaInfo(match) {
  try {
    if (!match || !match.lost || !match.found) return match;

    let reasons = Array.isArray(match.reasons) ? match.reasons.slice() : [];
    const existingDistance = reasons.find((r) => r?.k === "distance_m")?.v;

    const lostLat = toNumber(match.lost?.lat);
    const lostLng = toNumber(match.lost?.lng);
    const foundLat = toNumber(match.found?.lat);
    const foundLng = toNumber(match.found?.lng);

    let distanceM = toNumber(existingDistance);

    // Calculate distance_m here when it is not already available.
    if (
      distanceM == null &&
      lostLat != null &&
      lostLng != null &&
      foundLat != null &&
      foundLng != null
    ) {
      distanceM = Math.round(
        haversineMeters(lostLat, lostLng, foundLat, foundLng),
      );
      reasons = upsertReason(reasons, "distance_m", distanceM);
    }

    // Use the LOST report radius for area evaluation.
    const radiusM = reportRadiusMeters(match.lost);

    if (distanceM != null && radiusM != null) {
      const withinRadius = distanceM <= radiusM;
      const outsideRadiusM = Math.max(0, distanceM - radiusM);
      reasons = upsertReason(reasons, "within_radius", withinRadius);
      reasons = upsertReason(reasons, "outside_radius_m", outsideRadiusM);
    }

    return { ...match, reasons };
  } catch {
    return match;
  }
}

function secondaryColorValue(report) {
  const direct = String(report?.secondary_color || "")
    .trim()
    .toLowerCase();
  if (direct) return direct;
  const match = String(report?.description || "").match(
    /(?:Secondary color|Tilleggsfarge):\s*([^\n]+)/i,
  );
  return (
    String(match?.[1] || "")
      .trim()
      .toLowerCase() || null
  );
}
function reportColors(report) {
  return [report?.color, secondaryColorValue(report)]
    .map((value) =>
      String(value || "")
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);
}
function enrichMatchColorInfo(match) {
  if (!match?.lost || !match?.found) return match;
  const lostColors = reportColors(match.lost);
  const foundColors = reportColors(match.found);
  const sharedColor =
    lostColors.find((value) => foundColors.includes(value)) || null;
  let reasons = Array.isArray(match.reasons) ? match.reasons.slice() : [];
  // T1.9H: the database stores 1/0 and now compares both colours itself, so a colour it has
  // already scored is not added again here.
  const storedColorMatch = reasons.find((entry) => entry?.k === "color_match")?.v;
  const previousColorMatch = storedColorMatch === true || Number(storedColorMatch) === 1;
  reasons = upsertReason(reasons, "color_match", !!sharedColor);
  if (sharedColor)
    reasons = upsertReason(reasons, "matched_color", sharedColor);
  const score =
    sharedColor && !previousColorMatch
      ? Math.min(100, Number(match.score || 0) + 10)
      : Number(match.score || 0);
  reasons = upsertReason(
    reasons,
    "display_score_adjustment",
    score - Number(match.score || 0),
  );
  return { ...match, score, reasons };
}
// T1.9G: the matches the owner of a report sees, filtered and enriched the same way for the
// match list (GET /matches) and the case activity (GET /reports/:id/activity).
// Returns null when the report does not exist or belongs to someone else.
async function loadReportMatches(reportId, userId) {
  const { data: report, error: rErr } = await supaAdmin
    .from("reports")
    .select("id, type, user_id, status, visible_until, closed_at, archived_at, deleted_at")
    .eq("id", reportId)
    .eq("user_id", userId)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!report) return null;

  const isLost = report.type === "LOST";
  const { data: matches, error: mErr } = await supaAdmin
    .from("matches")
    .select(MATCH_SELECT)
    .or(isLost ? `lost_id.eq.${reportId}` : `found_id.eq.${reportId}`)
    .order("score", { ascending: false });
  if (mErr) throw mErr;

  // T1.9BO: on an expired (not closed) case the owner may look at possible matches for free,
  // without the other side's text or exact place; contact needs the case to be active again.
  const preview = isPreviewOwnReport(report);
  const filtered = (matches || [])
    .filter((m) => matchAccess(m, userId) === "full" || (preview && matchAccess(m, userId) === "preview"))
    .filter((m) => isTimeCompatible(m?.lost, m?.found))
    .map(enrichMatchAreaInfo)
    .map(enrichMatchColorInfo)
    // T1.9K: the hand-in place is shown only after the owner has confirmed the match.
    .map((m) => redactCustodyForViewer(m, userId))
    // T1.9AZ: a photo held by the check is shown to its owner only.
    .map((m) => dropHeldImages(m, userId))
    // T1.9GU: the photo comparison of two animal cases (a hint only).
    .map(photoSimilarity.shapeSimilarity)
    .map((m) => (matchAccess(m, userId) === "preview" ? previewMatchForViewer(m, userId) : m));
  return { report, matches: filtered };
}

// GET /matches?reportId=...
router.get("/", requireUser, async (req, res) => {
  try {
    const user = req.user;
    const reportId = String(req.query.reportId || "");
    if (!reportId) return res.status(400).json({ error: "reportId required" });

    const loaded = await loadReportMatches(reportId, user.id);
    if (!loaded) return res.status(404).json({ error: "Report not found" });
    return res.json({ matches: loaded.matches });
  } catch (e) {
    return res.status(500).json({ error: e?.message ?? "Server error" });
  }
});

// GET /matches/:id
router.get("/:id", requireUser, async (req, res) => {
  try {
    const user = req.user;
    const matchId = req.params.id;

    const { data: match, error } = await supaAdmin
      .from("matches")
      .select(MATCH_SELECT)
      .eq("id", matchId)
      .single();

    if (error || !match)
      return res.status(404).json({ error: "Match not found" });

    const owns =
      match?.lost?.user_id === user.id || match?.found?.user_id === user.id;
    if (!owns) return res.status(403).json({ error: "Not allowed" });

    // Hide closed, expired, archived, and chronologically impossible matches.
    // T1.9BO: the owner of an expired case still sees a preview (see previewMatchForViewer).
    const access = matchAccess(match, user.id);
    if (!access) {
      return res.status(404).json({ error: "Match not found" });
    }
    if (!isTimeCompatible(match?.lost, match?.found)) {
      return res.status(404).json({ error: "Match not found" });
    }

    // T1.9AX: the other party's helper level (level, stars and returns only; never the balance).
    let counterpartHelper = null;
    if (bonusEnabled()) {
      const otherId = match.lost.user_id === user.id ? match.found.user_id : match.lost.user_id;
      try {
        const st = otherId ? await helperStatus({ supa: supaAdmin, userId: otherId }) : null;
        if (st?.level) counterpartHelper = st;
      } catch (e) {
        console.warn("[bonus] helper status failed", e?.message ?? e);
      }
    }

    // T1.9GU: two animal cases not compared yet are compared now; the answer shows on the next visit.
    if (access === "full" && !match.photo_similarity && photoSimilarity.isAnimalMatch(match)) {
      void photoSimilarity.compareMatchById(match.id, { supa: supaAdmin }).catch((e) => console.warn("[photo-similarity] failed", e?.message || e));
    }
    let shown = dropHeldImages(redactCustodyForViewer(enrichMatchColorInfo(enrichMatchAreaInfo(match)), user.id), user.id);
    shown = photoSimilarity.shapeSimilarity(shown);
    // T1.9BP: while the finder's control question is open or did not match, the owner does not
    // see where the item was handed in.
    if (shown?.lost?.user_id === user.id && shown?.found?.custody_place != null) {
      const cq = await supaAdmin
        .from("control_questions")
        .select("status,created_at")
        .eq("context_type", "MATCH")
        .eq("context_id", match.id)
        .order("created_at", { ascending: false })
        .limit(1);
      if (!cq.error && custodyLocked(cq.data || [])) shown = { ...shown, custody_locked: true, found: { ...shown.found, custody_place: null } };
    }
    // T1.9DL: the other party opened this match: one view of their case (numbers only).
    if (access === "full") {
      const otherReportId = match.lost?.user_id === user.id ? match.found?.id : match.lost?.id;
      if (otherReportId) void require("../lib/caseStats").bumpStat(supaAdmin, { reportId: otherReportId, kind: "view", viewer: `u:${user.id}` });
    }
    // T1.9GJ: whether the owner must describe the item before the chat opens, and the latest claim.
    let claimRequired = false;
    let claim = null;
    if (access === "full" && match.status !== "CONFIRMED") {
      claimRequired = claims.claimCheckEnabled(match.lost?.user_id) && claims.claimNeededFor(match.found);
      if (claimRequired) claim = claims.claimView(await latestClaim(match.id), user.id);
    }
    return res.json({
      match: access === "preview" ? previewMatchForViewer(shown, user.id) : shown,
      counterpart_helper: access === "preview" ? null : counterpartHelper,
      claim_required: claimRequired,
      claim,
    });
  } catch (e) {
    return res.status(500).json({ error: e?.message ?? "Server error" });
  }
});

// POST /matches/:id/status
// body: { status: "SEEN" | "DISMISSED" | "CONFIRMED" }
router.post("/:id/status", requireUser, async (req, res) => {
  try {
    const user = req.user;
    const matchId = req.params.id;
    const status = req.body?.status;

    if (!isAllowedStatus(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const { data: match, error: mErr } = await supaAdmin
      .from("matches")
      .select(
        STATUS_SELECT,
      )
      .eq("id", matchId)
      .single();

    if (mErr || !match)
      return res.status(404).json({ error: "Match not found" });

    const ownsLost = match.lost?.user_id === user.id;
    const ownsFound = match.found?.user_id === user.id;
    if (!ownsLost && !ownsFound)
      return res.status(403).json({ error: "Not allowed" });

    // T1.9BO: a preview (own case expired) can be dismissed, but contact needs an active case.
    if (status === "CONFIRMED" && matchAccess(match, user.id) !== "full") {
      return res.status(409).json({ error: "MATCH_PREVIEW_ONLY" });
    }

    // 3A: The FOUND side cannot initiate contact. Only the LOST owner can confirm.
    if (status === "CONFIRMED" && !ownsLost) {
      return res.status(403).json({ error: "Only LOST owner can confirm" });
    }

    // T1.9GJ: a found item (not a pet) needs a claim the finder has approved before the chat opens.
    if (status === "CONFIRMED" && match.status !== "CONFIRMED" && claims.claimCheckEnabled(user.id) && claims.claimNeededFor(match.found)) {
      const latest = await latestClaim(matchId);
      if (latest?.status !== "APPROVED") return res.status(409).json({ error: "CLAIM_REQUIRED", claim: claims.claimView(latest, user.id) });
    }

    if (status !== "CONFIRMED") {
      const { error: uErr } = await supaAdmin.from("matches").update({ status }).eq("id", matchId);
      if (uErr) return res.status(400).json({ error: uErr.message });
      return res.json({ ok: true });
    }
    const confirmed = await confirmMatch(match, { notifyUserId: match.found?.user_id, notifyKey: "push.matchConfirmed" });
    if (confirmed.error) return res.status(confirmed.status).json({ error: confirmed.error });
    return res.json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e?.message ?? "Server error" });
  }
});

const STATUS_SELECT =
  "id, status, lost_id, found_id, lost:lost_id ( user_id, status, visible_until, closed_at, archived_at, deleted_at ), found:found_id ( user_id, category, status, visible_until, closed_at, archived_at, deleted_at )";

async function latestClaim(matchId) {
  const { data, error } = await supaAdmin
    .from("match_claims")
    .select("id, match_id, found_id, owner_id, finder_id, detail, status, created_at, decided_at")
    .eq("match_id", matchId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return (data || [])[0] || null;
}

/**
 * Confirms a match (once): status CONFIRMED, the conversation, the finder's bonus and one push to
 * notifyUserId. Used by the owner's confirmation and by the finder approving a claim (T1.9GJ).
 */
async function confirmMatch(match, { notifyUserId, notifyKey }) {
  const { error: uErr } = await supaAdmin.from("matches").update({ status: "CONFIRMED" }).eq("id", match.id);
  if (uErr) return { status: 400, error: uErr.message };

  // Create the conversation when the match is confirmed.
  const { error: cErr } = await supaAdmin.from("conversations").insert({ id: match.id });
  if (cErr && !String(cErr.message || "").toLowerCase().includes("duplicate")) {
    return { status: 500, error: "Failed to create conversation" };
  }

  if (match.status !== "CONFIRMED") {
    // T1.9AS: the owner confirming the match gives the finder 3 bonus (once per match).
    if (match.found?.user_id) {
      void awardSafely(
        { userId: match.found.user_id, event: "MATCH_CONFIRMED", sourceType: "match", sourceId: match.id, reportId: match.found_id, counterpartUserId: match.lost?.user_id },
        { supa: supaAdmin },
      );
    }
    // B2a: notify the other party on the first confirmation.
    if (notifyUserId) {
      try {
        await notifyUser({
          userId: notifyUserId,
          type: "MATCH_CONFIRMED",
          entityType: "match",
          entityId: match.id,
          titles: localizedPair(`${notifyKey}.title`),
          bodies: localizedPair(`${notifyKey}.body`),
        });
      } catch (nErr) {
        console.warn("[matches] notify MATCH_CONFIRMED failed", nErr?.message ?? nErr);
      }
    }
  }
  return { ok: true };
}

async function loadForClaim(matchId) {
  const { data, error } = await supaAdmin.from("matches").select(STATUS_SELECT).eq("id", matchId).maybeSingle();
  if (error) throw error;
  return data || null;
}

// T1.9GJ: POST /matches/:id/claim  { detail }
// The owner describes something that does not show in the photo. The finder is told and decides.
router.post("/:id/claim", requireUser, async (req, res) => {
  try {
    const user = req.user;
    const match = await loadForClaim(req.params.id);
    if (!match) return res.status(404).json({ error: "Match not found" });
    if (match.lost?.user_id !== user.id) return res.status(403).json({ error: "Only LOST owner can claim" });
    if (matchAccess(match, user.id) !== "full") return res.status(409).json({ error: "MATCH_PREVIEW_ONLY" });
    if (match.status === "CONFIRMED") return res.status(409).json({ error: "MATCH_ALREADY_CONFIRMED" });
    if (!claims.claimCheckEnabled(user.id) || !claims.claimNeededFor(match.found)) return res.status(409).json({ error: "CLAIM_NOT_NEEDED" });
    const detail = claims.normalizeDetail(req.body?.detail);
    if (detail.error) return res.status(400).json({ error: detail.error });

    const { data: claim, error } = await supaAdmin
      .from("match_claims")
      .insert({ match_id: match.id, found_id: match.found_id, owner_id: user.id, finder_id: match.found?.user_id, detail: detail.value })
      .select("id, match_id, found_id, owner_id, finder_id, detail, status, created_at, decided_at")
      .single();
    if (error) {
      if (error.code === "23505") return res.status(409).json({ error: "CLAIM_PENDING" });
      throw error;
    }

    try {
      await notifyUser({
        userId: match.found?.user_id,
        type: "MATCH_CLAIM",
        entityType: "match",
        entityId: match.id,
        titles: localizedPair("push.matchClaim.title"),
        bodies: localizedPair("push.matchClaim.body"),
      });
    } catch (nErr) {
      console.warn("[claims] notify finder failed", nErr?.message ?? nErr);
    }

    // Three claims on different found items within 30 days: tell the admins.
    try {
      const since = new Date(Date.now() - claims.FISHING_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const { data: recent } = await supaAdmin.from("match_claims").select("found_id, created_at").eq("owner_id", user.id).gte("created_at", since);
      const count = claims.distinctClaimedItems(recent || []);
      const firstForItem = (recent || []).filter((r) => r.found_id === match.found_id).length === 1;
      if (count >= claims.FISHING_THRESHOLD && firstForItem) {
        await notifyAdminsClaim({ type: "CLAIM_PATTERN", key: "push.claimPattern", params: { count }, matchId: match.id });
      }
    } catch (e) {
      console.warn("[claims] pattern check failed", e?.message ?? e);
    }

    return res.status(201).json({ ok: true, claim: claims.claimView(claim, user.id) });
  } catch (e) {
    return res.status(500).json({ error: e?.message ?? "Server error" });
  }
});

// T1.9GJ: POST /matches/:id/claim/decide  { decision: "APPROVE" | "REJECT" | "FLAG" }
// The finder decides. Approve confirms the match and opens the chat; reject and flag tell the
// owner it was not recognised (flag also tells the admins). The owner may try again.
router.post("/:id/claim/decide", requireUser, async (req, res) => {
  try {
    const user = req.user;
    const status = claims.decisionStatus(req.body?.decision);
    if (!status) return res.status(400).json({ error: "INVALID_DECISION" });
    const match = await loadForClaim(req.params.id);
    if (!match) return res.status(404).json({ error: "Match not found" });
    if (match.found?.user_id !== user.id) return res.status(403).json({ error: "Only FOUND owner can decide" });
    // Approving opens the chat, which needs the owner's case to be active (as when the owner confirms).
    if (claims.decisionStatus(req.body?.decision) === "APPROVED" && matchAccess(match, match.lost?.user_id) !== "full") {
      return res.status(409).json({ error: "MATCH_PREVIEW_ONLY" });
    }
    const pending = await latestClaim(match.id);
    if (!pending || pending.status !== "PENDING") return res.status(409).json({ error: "NO_PENDING_CLAIM" });

    const { data: decided, error } = await supaAdmin
      .from("match_claims")
      .update({ status, decided_at: new Date().toISOString() })
      .eq("id", pending.id)
      .eq("status", "PENDING")
      .select("id, match_id, found_id, owner_id, finder_id, detail, status, created_at, decided_at")
      .maybeSingle();
    if (error) throw error;
    if (!decided) return res.status(409).json({ error: "NO_PENDING_CLAIM" });

    if (status === "APPROVED") {
      const confirmed = await confirmMatch(match, { notifyUserId: match.lost?.user_id, notifyKey: "push.matchClaimApproved" });
      if (confirmed.error) return res.status(confirmed.status).json({ error: confirmed.error });
    } else {
      try {
        await notifyUser({
          userId: match.lost?.user_id,
          type: "MATCH_CLAIM_REJECTED",
          entityType: "match",
          entityId: match.id,
          titles: localizedPair("push.matchClaimRejected.title"),
          bodies: localizedPair("push.matchClaimRejected.body"),
        });
      } catch (nErr) {
        console.warn("[claims] notify owner failed", nErr?.message ?? nErr);
      }
      if (status === "FLAGGED") await notifyAdminsClaim({ type: "CLAIM_FLAGGED", key: "push.claimFlagged", matchId: match.id });
    }
    return res.json({ ok: true, claim: claims.claimView(decided, user.id) });
  } catch (e) {
    return res.status(500).json({ error: e?.message ?? "Server error" });
  }
});

router.post("/:id/messages", requireUser, async (req, res) => {
  try {
    const body = String(req.body?.body || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!body || body.length > 1000)
      return res.status(400).json({ error: "INVALID_MESSAGE" });
    const q = await supaAdmin
      .from("matches")
      .select("id,lost:lost_id(user_id),found:found_id(user_id)")
      .eq("id", req.params.id)
      .maybeSingle();
    if (q.error) throw q.error;
    const m = q.data;
    const users = [m?.lost?.user_id, m?.found?.user_id];
    if (!m || !users.includes(req.user.id))
      return res.status(404).json({ error: "MATCH_NOT_FOUND" });
    // T1.9M: no messages when either side has blocked the other or an account is suspended.
    const otherUser = users.find((x) => x && x !== req.user.id);
    if (otherUser && (await isChatClosed(req.user.id, otherUser))) return res.status(403).json({ error: "CHAT_CLOSED" });
    // T1.9L: 30 messages per minute and 500 per day per user.
    for (const name of ["messagesPerMinute", "messagesPerDay"]) {
      const limit = await checkLimit(supaAdmin, { name, table: "messages", column: "sender_id", userId: req.user.id });
      if (!limit.allowed) return res.status(429).json(limitResponse(limit));
    }
    const ins = await supaAdmin
      .from("messages")
      .insert({ conversation_id: m.id, sender_id: req.user.id, body })
      .select("*")
      .single();
    if (ins.error) throw ins.error;
    const other = users.find((x) => x && x !== req.user.id);
    if (other)
      await notifyUser({
        userId: other,
        type: "NEW_MESSAGE",
        entityType: "chat",
        entityId: m.id,
        titles: localizedPair("push.newMessage.title"),
        bodies: localizedPair("push.newMessage.body"),
      });
    // T1.9FM: an organization has no phone; its members get an e-mail instead.
    if (other && !req.orgActing) void require("../lib/orgNotify").notifyOrgOfMessage({ recipientUserId: other, matchId: m.id });
    return res.json({ ok: true, message: ins.data });
  } catch (e) {
    return res.status(500).json({ error: e?.message || "MESSAGE_SEND_FAILED" });
  }
});
module.exports = router;
module.exports.loadReportMatches = loadReportMatches;
module.exports.matchAccess = matchAccess;
module.exports.previewMatchForViewer = previewMatchForViewer;
