"use strict";
// T1.9GJ: protection against "fishing" for valuables. Before the chat opens for a found item
// (every category except pets, where time matters), the owner describes something that does not
// show in the photo; the finder approves, rejects (the owner may try again, any number of times)
// or flags it. Three claims on different found items within 30 days alert the admins.
// Switch (server, Render):
//   CLAIM_CHECK_ENABLED=true        on for everyone (set when 1.0.1 is out)
//   CLAIM_CHECK_TEST_USER_IDS=a,b   on only for these owners (TestFlight testing)
// Off by default, so builds without the claim screens (1.0.0) keep confirming directly.

const CLAIM_DETAIL_MIN = 5;
const CLAIM_DETAIL_MAX = 500;
const FISHING_WINDOW_DAYS = 30;
const FISHING_THRESHOLD = 3;
const DECISIONS = Object.freeze({ APPROVE: "APPROVED", REJECT: "REJECTED", FLAG: "FLAGGED" });

function idList(value) {
  return new Set(String(value || "").split(",").map((x) => x.trim()).filter(Boolean));
}

/** Is the claim step on for this owner? */
function claimCheckEnabled(ownerId, env = process.env) {
  if (String(env.CLAIM_CHECK_ENABLED || "").trim().toLowerCase() === "true") return true;
  return !!ownerId && idList(env.CLAIM_CHECK_TEST_USER_IDS).has(String(ownerId));
}

/** Every found item needs a claim except pets. */
function claimNeededFor(found) {
  return String(found?.category || "").trim().toUpperCase() !== "PETS";
}

function normalizeDetail(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length < CLAIM_DETAIL_MIN) return { error: "CLAIM_DETAIL_TOO_SHORT" };
  if (text.length > CLAIM_DETAIL_MAX) return { error: "CLAIM_DETAIL_TOO_LONG" };
  return { value: text };
}

/** "APPROVE" | "REJECT" | "FLAG" -> the stored status, or null. */
function decisionStatus(value) {
  return DECISIONS[String(value || "").trim().toUpperCase()] || null;
}

/** What the app gets: the two parties see the description; nobody else gets the row. */
function claimView(claim, viewerId) {
  if (!claim) return null;
  const party = claim.owner_id === viewerId || claim.finder_id === viewerId;
  if (!party) return null;
  return {
    id: claim.id,
    status: claim.status,
    detail: claim.detail,
    mine: claim.owner_id === viewerId,
    created_at: claim.created_at,
    decided_at: claim.decided_at || null,
  };
}

/** Different found items an owner has claimed within the window (rows: { found_id, created_at }). */
function distinctClaimedItems(rows, now = Date.now(), days = FISHING_WINDOW_DAYS) {
  const since = now - days * 24 * 60 * 60 * 1000;
  return new Set((rows || []).filter((r) => Date.parse(r.created_at || "") >= since).map((r) => r.found_id)).size;
}

module.exports = {
  CLAIM_DETAIL_MIN,
  CLAIM_DETAIL_MAX,
  FISHING_WINDOW_DAYS,
  FISHING_THRESHOLD,
  claimCheckEnabled,
  claimNeededFor,
  normalizeDetail,
  decisionStatus,
  claimView,
  distinctClaimedItems,
};
