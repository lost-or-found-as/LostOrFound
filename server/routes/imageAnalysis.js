"use strict";
// T1.9AI: photo analysis for registration (guests too, they can report finds).
//   POST /image-analysis   { images: ["<base64 JPEG>", ...] }  (1-3 photos of one item; T1.9AW)
//                          { image: "<base64 JPEG>" }            (builds before T1.9AW)
//   200 { status: "OK" | "UNSURE" | "NO_ITEM", suggestion: { category, item, colors, brand, size, confidence, alternatives } }
//   429 IMAGE_ANALYSIS_DAILY_LIMIT · 503 IMAGE_ANALYSIS_DISABLED · 502 ANALYSIS_UNAVAILABLE / ANALYSIS_TIMEOUT
// The app treats every error the same way: the suggestion card is hidden and search works as before.
const express = require("express");
const router = express.Router();
const { supaAdmin } = require("../supabaseClient");
const { requireUserOrGuest } = require("../mw/auth");
const analysis = require("../lib/imageAnalysis");

const DAY_MS = 24 * 60 * 60 * 1000;
const ORG_DAILY_LIMIT = 300;

async function usedToday(userId) {
  const { count, error } = await supaAdmin
    .from("image_analyses")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("status", "FAILED")
    .gte("created_at", new Date(Date.now() - DAY_MS).toISOString());
  if (error) throw error;
  return Number(count || 0);
}

async function record(row) {
  const { error } = await supaAdmin.from("image_analyses").insert(row);
  if (error) console.warn("[image-analysis] could not record", error.message);
}

router.post("/", requireUserOrGuest, async (req, res) => {
  const userId = req.user?.id;
  const isGuest = !!req.isGuest;
  if (!analysis.analysisEnabled()) return res.status(503).json({ error: "IMAGE_ANALYSIS_DISABLED" });
  let images;
  try {
    images = analysis.requestImages(req.body);
  } catch (e) {
    return res.status(400).json({ error: e.code || "IMAGE_INVALID" });
  }
  const started = Date.now();
  try {
    // T1.9AV: test accounts in IMAGE_ANALYSIS_UNLIMITED_USER_IDS skip the daily limit; guests never do.
    if (isGuest || !analysis.unlimitedUser(userId)) {
      // T1.9FI: an organization registering many items gets the larger organization limit.
      const limit = isGuest ? analysis.DAILY_LIMIT.guest : req.orgActing ? ORG_DAILY_LIMIT : analysis.DAILY_LIMIT.account;
      const used = await usedToday(userId);
      if (used >= limit) return res.status(429).json({ error: "IMAGE_ANALYSIS_DAILY_LIMIT", limit, used });
    }

    const answer = await analysis.askModel(images);
    const suggestion = analysis.validateSuggestion(answer.raw);
    await record({
      user_id: userId,
      is_guest: isGuest,
      status: suggestion.status,
      model: answer.model,
      input_tokens: answer.inputTokens,
      output_tokens: answer.outputTokens,
      duration_ms: Date.now() - started,
      suggestion,
    });
    const { status, ...rest } = suggestion;
    return res.json({ status, suggestion: rest });
  } catch (e) {
    const code = e?.code || "ANALYSIS_UNAVAILABLE";
    console.warn("[image-analysis] failed", { code, providerStatus: e?.providerStatus, stopReason: e?.stopReason, snippet: e?.snippet });
    await record({ user_id: userId, is_guest: isGuest, status: "FAILED", error_code: String(code).slice(0, 60), duration_ms: Date.now() - started });
    // T1.9BD: an answer without usable JSON (the model wrote prose, or refused) is not a server
    // fault: the app gets «no suggestion» and the user picks the item as usual. Logged, not alerted.
    if (code === "ANALYSIS_UNREADABLE") {
      const { status: _ignored, ...empty } = analysis.validateSuggestion({});
      return res.json({ status: "NO_ITEM", suggestion: empty });
    }
    return res.status(code === "ANALYSIS_TIMEOUT" ? 504 : 502).json({ error: code });
  }
});

module.exports = router;
