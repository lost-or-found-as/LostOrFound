"use strict";
// T1.9GU: on a match between two animal cases, the server compares the first public photo of
// each side once with an AI model (Claude Haiku via the Anthropic API, like the photo check) and
// keeps the answer on the match: HIGH, SOME, LOW or UNKNOWN. Both parties see it as a hint in
// «Slik ligner sakene»; it never changes the score, the order or whether a match is shown.
// UNKNOWN (no animal clearly visible, or no usable answer after a few tries) is not shown.
// Only photos that passed the photo check (moderation_status OK) are sent, the photos are not
// stored by the AI service, and only the verdict is kept.
//
// Runs when a party opens the match (if not compared yet) and every 10 minutes for new matches.
// Server settings: IMAGE_ANALYSIS_ENABLED + ANTHROPIC_API_KEY (as the photo check);
// PHOTO_SIMILARITY_ENABLED=false turns only this off; PHOTO_SIMILARITY_MODEL is optional.
const { isAnimal } = require("./reportPet");
const { storedImageLocation } = require("./imageModeration");

const API_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-haiku-5-5";
const TIMEOUT_MS = 25000;
const MAX_BYTES = 4.5 * 1024 * 1024;
const MAX_ATTEMPTS = 3; // failed model calls before the match is marked UNKNOWN
const RETRY_AFTER_MS = 60 * 60 * 1000; // a match without a usable photo is looked at again after an hour
const LOOKBACK_DAYS = 30; // the background job only looks at matches this new
const LEVELS = new Set(["HIGH", "SOME", "LOW", "UNKNOWN"]);
const SHOWN = new Set(["HIGH", "SOME", "LOW"]);

function similarityEnabled(env = process.env) {
  if (String(env.PHOTO_SIMILARITY_ENABLED || "").toLowerCase() === "false") return false;
  return String(env.IMAGE_ANALYSIS_ENABLED || "").toLowerCase() === "true" && !!String(env.ANTHROPIC_API_KEY || "").trim();
}

/** True when both sides of the match are animal cases. */
function isAnimalMatch(match) {
  return !!match?.lost && !!match?.found && isAnimal(match.lost.category, match.lost.subcategory_key) && isAnimal(match.found.category, match.found.subcategory_key);
}

/** The first photo of a report that passed the photo check, or null. Held and unchecked photos are never sent. */
function comparablePhoto(report) {
  const list = (report?.report_images || []).filter((img) => img?.path && img.moderation_status === "OK");
  list.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
  return list[0] || null;
}

function similarityPrompt() {
  return [
    "You help reunite lost pets with their owners. You get two photos: the first from the owner of a lost animal, the second from someone who found or saw an animal.",
    "Judge how likely it is that both photos show the SAME individual animal.",
    "Look at species, breed type, size and build, coat colours, patterns and markings, ears, tail, eyes and any collar.",
    "Ignore background, lighting, angle, photo quality and pose. A dirty, wet or scared animal can look different from a home photo.",
    'Answer with ONE JSON object and nothing else: {"similarity":"HIGH"|"SOME"|"LOW"|"UNKNOWN"}',
    "- HIGH: very likely the same animal; distinctive markings or features agree and nothing clearly differs.",
    "- SOME: could be the same animal; the general look agrees but details are unclear or not distinctive.",
    "- LOW: probably not the same animal; clear differences in species, colours, markings or build.",
    "- UNKNOWN: one of the photos does not clearly show an animal, or you cannot judge.",
  ].join("\n");
}

function parseSimilarity(text) {
  const s = String(text || "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const v = JSON.parse(s.slice(start, end + 1));
      const level = String(v?.similarity || "").toUpperCase();
      if (LEVELS.has(level)) return level;
    } catch {
      // Falls through to the plain reading below.
    }
  }
  const m = s.match(/"similarity"\s*:\s*"([A-Za-z]+)"/);
  const level = m ? m[1].toUpperCase() : "";
  return LEVELS.has(level) ? level : null;
}

/** Asks the model about two JPEGs (base64). Returns HIGH, SOME, LOW, UNKNOWN, or null when there was no usable answer. */
async function judgeSimilarity(lostBase64, foundBase64, { env = process.env, fetchImpl = fetch, log = console } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetchImpl(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-api-key": String(env.ANTHROPIC_API_KEY || ""), "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: String(env.PHOTO_SIMILARITY_MODEL || env.IMAGE_ANALYSIS_MODEL || DEFAULT_MODEL),
        max_tokens: 1024,
        system: similarityPrompt(),
        messages: [{ role: "user", content: [
          { type: "text", text: "Photo 1 (the lost animal):" },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: lostBase64 } },
          { type: "text", text: "Photo 2 (the found or seen animal):" },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: foundBase64 } },
          { type: "text", text: "Is this the same animal? JSON only." },
        ] }],
      }),
    });
    const json = await r.json().catch(() => null);
    if (!r.ok) {
      log.warn?.(`[photo-similarity] no answer: HTTP ${r.status} ${json?.error?.type || ""}`.trim());
      return null;
    }
    const level = parseSimilarity((json?.content || []).filter((b) => b?.type === "text").map((b) => b.text).join("\n"));
    if (!level) log.warn?.(`[photo-similarity] no answer: unreadable (stop_reason ${json?.stop_reason || "none"})`);
    return level;
  } catch (e) {
    log.warn?.(`[photo-similarity] no answer: request failed (${e?.name || "Error"})`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads a stored photo as base64, or null when it is missing, not a JPEG or too large. */
async function photoBase64(supa, path, env) {
  const { bucket, objectPath } = storedImageLocation(path, env);
  const { data: blob, error } = await supa.storage.from(bucket).download(objectPath);
  if (error || !blob) return null;
  const buffer = Buffer.from(await blob.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_BYTES || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  return buffer.toString("base64");
}

const MATCH_FIELDS = `
  id, photo_similarity, photo_similarity_attempts,
  lost:lost_id ( id, category, subcategory_key, report_images ( path, sort_order, created_at, moderation_status ) ),
  found:found_id ( id, category, subcategory_key, report_images ( path, sort_order, created_at, moderation_status ) )`;

const inFlight = new Set();

/**
 * Compares one match (row with MATCH_FIELDS) and saves the result. Returns the saved level, or
 * null when nothing was saved (not animals, a photo missing, or no answer yet).
 */
async function compareMatchRow(row, { supa, env = process.env, fetchImpl = fetch, log = console, now = Date.now() }) {
  if (!similarityEnabled(env) || !row?.id || row.photo_similarity || !isAnimalMatch(row)) return null;
  if (inFlight.has(row.id)) return null;
  inFlight.add(row.id);
  try {
    const checkedAt = new Date(now).toISOString();
    const touch = (patch) => supa.from("matches").update({ photo_similarity_checked_at: checkedAt, ...patch }).eq("id", row.id).is("photo_similarity", null);
    const lostPhoto = comparablePhoto(row.lost);
    const foundPhoto = comparablePhoto(row.found);
    if (!lostPhoto || !foundPhoto) {
      // A photo may still be added or checked; look again later.
      const u = await touch({});
      if (u.error) throw u.error;
      return null;
    }
    const [lostB64, foundB64] = await Promise.all([photoBase64(supa, lostPhoto.path, env), photoBase64(supa, foundPhoto.path, env)]);
    let level = lostB64 && foundB64 ? await judgeSimilarity(lostB64, foundB64, { env, fetchImpl, log }) : null;
    const attempts = (Number(row.photo_similarity_attempts) || 0) + 1;
    if (!level && attempts < MAX_ATTEMPTS) {
      const u = await touch({ photo_similarity_attempts: attempts });
      if (u.error) throw u.error;
      return null;
    }
    level = level || "UNKNOWN";
    const u = await touch({ photo_similarity: level, photo_similarity_attempts: attempts });
    if (u.error) throw u.error;
    log.log?.(`[photo-similarity] ${level}`);
    return level;
  } finally {
    inFlight.delete(row.id);
  }
}

/** Compares one match by id (used when a party opens the match). */
async function compareMatchById(matchId, deps) {
  if (!similarityEnabled(deps.env)) return null;
  const { data, error } = await deps.supa.from("matches").select(MATCH_FIELDS).eq("id", matchId).maybeSingle();
  if (error) throw error;
  return data ? compareMatchRow(data, deps) : null;
}

/** Compares new animal matches that have not been compared yet (oldest try first). */
async function comparePending({ supa, limit = 10, env = process.env, now = Date.now(), ...deps }) {
  if (!similarityEnabled(env)) return { compared: 0 };
  const since = new Date(now - LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const retryBefore = new Date(now - RETRY_AFTER_MS).toISOString();
  const { data, error } = await supa.from("matches")
    .select(MATCH_FIELDS.replace("lost:lost_id (", "lost:lost_id!inner (").replace("found:found_id (", "found:found_id!inner ("))
    .is("photo_similarity", null)
    .eq("lost.category", "PETS")
    .eq("found.category", "PETS")
    .gte("created_at", since)
    .or(`photo_similarity_checked_at.is.null,photo_similarity_checked_at.lt.${retryBefore}`)
    .order("photo_similarity_checked_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  if (error) throw error;
  let compared = 0;
  for (const row of data || []) {
    try {
      if (await compareMatchRow(row, { supa, env, now, ...deps })) compared += 1;
    } catch (e) {
      (deps.log || console).warn?.("[photo-similarity] failed", e?.message || e);
    }
  }
  return { compared };
}

function schedulePhotoSimilarity({ supa, log = console, everyMs = 10 * 60 * 1000 } = {}) {
  const run = () => comparePending({ supa, log }).catch((e) => log.warn?.("[photo-similarity] run failed", e?.message || e));
  const first = setTimeout(run, 2 * 60 * 1000);
  first.unref?.();
  const t = setInterval(run, everyMs);
  t.unref?.();
  return t;
}

/** What the app gets: the level when it is shown (animals only), else null. Internal fields are removed. */
function shapeSimilarity(match) {
  if (!match) return match;
  const level = isAnimalMatch(match) && SHOWN.has(match.photo_similarity) ? match.photo_similarity : null;
  const { photo_similarity_checked_at: _c, photo_similarity_attempts: _a, ...rest } = match;
  return { ...rest, photo_similarity: level };
}

module.exports = {
  MAX_ATTEMPTS,
  similarityEnabled,
  isAnimalMatch,
  comparablePhoto,
  similarityPrompt,
  parseSimilarity,
  judgeSimilarity,
  compareMatchRow,
  compareMatchById,
  comparePending,
  schedulePhotoSimilarity,
  shapeSimilarity,
};
