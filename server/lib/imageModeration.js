"use strict";
// T1.9AZ: every report photo is checked before strangers see it. A photo whose main subject is a
// person, or that shows nudity, an ID card or document, or violence, is HELD: only the owner sees
// it (not the share page, the poster or the other side of a match). Other photos become OK.
// Photos not checked yet (status null) are shown in matches as before but not on public pages.
// Runs right after upload and every hour for photos that are still unchecked.
// Uses the same model and key as the photo analysis (IMAGE_ANALYSIS_ENABLED + ANTHROPIC_API_KEY).
const API_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-haiku-5-5";
const TIMEOUT_MS = 20000;
const MAX_BYTES = 4.5 * 1024 * 1024;
const REASONS = new Set(["PERSON", "NUDITY", "DOCUMENT", "VIOLENCE", "OTHER"]);

function moderationEnabled(env = process.env) {
  return String(env.IMAGE_ANALYSIS_ENABLED || "").toLowerCase() === "true" && !!String(env.ANTHROPIC_API_KEY || "").trim();
}

function moderationPrompt() {
  return [
    "You check photos for a public lost-and-found notice. The photo should show a lost or found item or animal.",
    'Answer with ONE JSON object and nothing else: {"public_ok":true|false,"reason":"PERSON"|"NUDITY"|"DOCUMENT"|"VIOLENCE"|"OTHER"|null}',
    "- PERSON: a person is the main subject, or a face is clearly shown in a way that identifies someone. Hands, arms or a person far in the background behind the item or animal are fine.",
    "- NUDITY: nudity or sexual content.",
    "- DOCUMENT: an ID card, passport, bank card, letter, screen or other document with personal details is readable.",
    "- VIOLENCE: violence, blood or gore.",
    "- OTHER: anything else that should clearly not be on a public notice.",
    "Items, pets, bags, keys, bikes and places are ok. When the item or animal is the main subject, answer public_ok true.",
  ].join("\n");
}

function parseVerdict(text) {
  const s = String(text || "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const v = JSON.parse(s.slice(start, end + 1));
      if (v?.public_ok === true) return { status: "OK", reason: null };
      if (v?.public_ok === false) return { status: "HELD", reason: REASONS.has(v.reason) ? v.reason : "OTHER" };
    } catch {
      // Falls through to the plain reading below.
    }
  }
  // T1.9EB: an answer wrapped in extra words or cut off after the verdict still counts.
  const m = s.match(/"public_ok"\s*:\s*(true|false)/);
  if (!m) return null;
  if (m[1] === "true") return { status: "OK", reason: null };
  const r = s.match(/"reason"\s*:\s*"([A-Z]+)"/);
  return { status: "HELD", reason: r && REASONS.has(r[1]) ? r[1] : "OTHER" };
}

/** Asks the model about one JPEG (base64). Returns { status, reason } or null when it could not answer. */
async function judgeImage(base64, { env = process.env, fetchImpl = fetch, log = console } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetchImpl(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-api-key": String(env.ANTHROPIC_API_KEY || ""), "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: String(env.IMAGE_ANALYSIS_MODEL || DEFAULT_MODEL),
        // T1.9EF: the model may spend tokens before the text (stop_reason max_tokens with no or cut text
        // in the 12.12 log), so the answer gets ample room; it is still only a short JSON line.
        max_tokens: 1024,
        system: moderationPrompt(),
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } },
          { type: "text", text: "Can this photo be shown on a public lost-and-found notice? JSON only." },
        ] }],
      }),
    });
    const json = await r.json().catch(() => null);
    // T1.9BO: say why there was no answer (status and error type only, never the photo).
    if (!r.ok) {
      log.warn?.(`[image-moderation] no verdict: HTTP ${r.status} ${json?.error?.type || ""}`.trim());
      return null;
    }
    const verdict = parseVerdict((json?.content || []).filter((b) => b?.type === "text").map((b) => b.text).join("\n"));
    if (!verdict) {
      // T1.9CB: the model looked at the photo but gave no usable answer (it may decline to talk
      // about a bank card or ID). Asking again gives the same answer, so the photo was never
      // checked and stayed visible in matches. Keep it to the owner instead.
      // T1.9EB: the start of the answer is logged (model text only, never the photo) so a wrong
      // hold can be explained.
      const said = (json?.content || []).filter((b) => b?.type === "text").map((b) => b.text).join(" ").replace(/\s+/g, " ").slice(0, 120);
      const kinds = (json?.content || []).map((b) => b?.type || "?").join(",") || "none";
      log.warn?.(`[image-moderation] no verdict: unreadable answer (stop_reason ${json?.stop_reason || "none"}, blocks ${kinds}), held: ${said}`);
      // `silent`: no notice to the owner; the case page still shows that a photo is not public.
      return { status: "HELD", reason: "OTHER", silent: true };
    }
    return verdict;
  } catch (e) {
    log.warn?.(`[image-moderation] no verdict: request failed (${e?.name || "Error"})`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * T1.9BN: where a stored photo lives. Paths are "<bucket>/reports/<id>/<file>"; an older path
 * without the bucket name ("reports/<id>/<file>") lives in the default photo bucket.
 */
function storedImageLocation(path, env = process.env) {
  const defaultBucket = env.BUCKET_REPORT_IMAGES || "report-images";
  const value = String(path || "").replace(/^\/+/, "");
  if (value.startsWith(`${defaultBucket}/`)) return { bucket: defaultBucket, objectPath: value.slice(defaultBucket.length + 1) };
  if (value.startsWith("reports/")) return { bucket: defaultBucket, objectPath: value };
  const [bucket, ...rest] = value.split("/");
  return { bucket, objectPath: rest.join("/") };
}

/** True only when the folder can be listed and the file is not in it. */
async function storedFileMissing(supa, bucket, objectPath) {
  try {
    const parts = String(objectPath || "").split("/");
    const name = parts.pop();
    if (!name) return false;
    const { data, error } = await supa.storage.from(bucket).list(parts.join("/"), { search: name, limit: 100 });
    if (error || !Array.isArray(data)) return false;
    return !data.some((f) => f?.name === name);
  } catch {
    return false;
  }
}

/** Checks one stored photo and saves the result. Returns the status, or null (try again later). */
async function moderateImageRow(row, { supa, env = process.env, fetchImpl = fetch, notifyHeld, log = console, now = Date.now() }) {
  if (!moderationEnabled(env) || !row?.path) return null;
  const { bucket, objectPath } = storedImageLocation(row.path, env);
  const { data: blob, error } = await supa.storage.from(bucket).download(objectPath);
  if (error || !blob) {
    const message = String(error?.message || "no data");
    // T1.9BO: a photo whose file is gone can never be checked or shown. Keep it off public
    // pages and stop retrying it every hour. «Gone» is confirmed by listing the folder, so an
    // access or bucket problem never holds photos by mistake.
    if (await storedFileMissing(supa, bucket, objectPath)) {
      log.warn?.(`[image-moderation] file missing, held (${message})`);
      const u = await supa.from("report_images")
        .update({ moderation_status: "HELD", moderation_reason: "OTHER", moderation_checked_at: new Date(now).toISOString() })
        .eq("id", row.id).is("moderation_status", null);
      if (u.error) throw u.error;
      return "HELD";
    }
    log.warn?.("[image-moderation] download failed", message);
    return null;
  }
  const buffer = Buffer.from(await blob.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_BYTES || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    // Not a JPEG we can send, or too large: keep it off public pages.
    const u = await supa.from("report_images").update({ moderation_status: "HELD", moderation_reason: "OTHER", moderation_checked_at: new Date(now).toISOString() }).eq("id", row.id);
    if (u.error) throw u.error;
    return "HELD";
  }
  const verdict = await judgeImage(buffer.toString("base64"), { env, fetchImpl, log });
  if (!verdict) return null;
  const u = await supa.from("report_images")
    .update({ moderation_status: verdict.status, moderation_reason: verdict.reason, moderation_checked_at: new Date(now).toISOString() })
    .eq("id", row.id).is("moderation_status", null);
  if (u.error) throw u.error;
  log.log?.(`[image-moderation] ${verdict.status}${verdict.reason ? ` ${verdict.reason}` : ""}`);
  // T1.9CB: only a clear finding (person, document, nudity, violence) on a fresh upload is told to
  // the owner. The hourly catch-up and unreadable answers stay silent: on 3 Dec a backlog of old
  // test photos was held at once and sent a push for every photo.
  if (verdict.status === "HELD" && notifyHeld && !verdict.silent) {
    try { await notifyHeld(row, verdict.reason); } catch (e) { log.warn?.("[image-moderation] notice failed", e?.message || e); }
  }
  return verdict.status;
}

/** Checks photos that are still unchecked (oldest first). */
async function moderatePending({ supa, limit = 20, ...deps }) {
  if (!moderationEnabled(deps.env)) return { checked: 0 };
  const { data, error } = await supa.from("report_images").select("id,report_id,path,created_by")
    .is("moderation_status", null).order("created_at", { ascending: true }).limit(limit);
  if (error) throw error;
  let checked = 0;
  // T1.9CB: the catch-up never sends notices (see moderateImageRow).
  const { notifyHeld: _quiet, ...rest } = deps;
  for (const row of data || []) {
    try {
      if (await moderateImageRow(row, { supa, ...rest })) checked += 1;
    } catch (e) {
      (deps.log || console).warn?.("[image-moderation] failed", e?.message || e);
    }
  }
  return { checked };
}

function scheduleImageModeration({ supa, log = console, everyMs = 60 * 60 * 1000, notifyHeld } = {}) {
  const run = () => moderatePending({ supa, log, notifyHeld }).catch((e) => log.warn?.("[image-moderation] run failed", e?.message || e));
  const first = setTimeout(run, 60 * 1000);
  first.unref?.();
  const t = setInterval(run, everyMs);
  t.unref?.();
  return t;
}

/** Paths of HELD photos that this user does not own (they must not see them). T1.9CB: while the
 *  check is on, a photo that has not been checked yet is also kept from others. */
async function heldPathsForOthers(supa, userId, paths, env = process.env) {
  const list = [...new Set((paths || []).filter(Boolean))];
  if (!list.length) return new Set();
  let query = supa.from("report_images").select("path,reports(user_id)").in("path", list);
  query = moderationEnabled(env) ? query.or("moderation_status.eq.HELD,moderation_status.is.null") : query.eq("moderation_status", "HELD");
  const { data, error } = await query;
  if (error) throw error;
  return new Set((data || []).filter((r) => r.reports?.user_id !== userId).map((r) => r.path));
}

/** Removes HELD photos from the other side of a match (the viewer keeps their own). T1.9CB: while
 *  the check is on, photos not checked yet are removed too (they are usually checked within seconds). */
function dropHeldImages(match, userId, env = process.env) {
  if (!match) return match;
  const strict = moderationEnabled(env);
  for (const side of ["lost", "found"]) {
    const rep = match[side];
    if (!rep || rep.user_id === userId || !Array.isArray(rep.report_images)) continue;
    rep.report_images = rep.report_images.filter((img) => img.moderation_status !== "HELD" && !(strict && img.moderation_status == null));
  }
  for (const side of ["lost", "found"]) {
    for (const img of match[side]?.report_images || []) delete img.moderation_status;
  }
  return match;
}

module.exports = {
  storedImageLocation, storedFileMissing, moderationEnabled, moderationPrompt, parseVerdict, judgeImage, moderateImageRow, moderatePending, scheduleImageModeration, heldPathsForOthers, dropHeldImages };
