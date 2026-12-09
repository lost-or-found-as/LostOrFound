"use strict";
const express = require("express");
const router = express.Router();
const { supaAdmin } = require("../supabaseClient");
const { requireUser } = require("../mw/auth");
const { notifyUser } = require("../lib/userNotify");
const { localizedPair } = require("../lib/messages");
const { isChatClosed } = require("../lib/chatSafetyStore");
const { bonusEnabled, helperStatus } = require("../lib/helperBonus");
const { solvedChatState } = require("../lib/chatAfterSolved");
/** T1.9BM: open 7 days after the case is solved, then read-only. */
async function solvedState(o) {
  const { data, error } = await supaAdmin.from("reports").select("status,closed_at").eq("id", o.report_id).maybeSingle();
  if (error) throw error;
  return solvedChatState(data ? [data] : []);
}

/** T1.9AX: the other party's helper level (level, stars and returns only), while the bonus is on. */
async function counterpartHelper(o, userId) {
  if (!bonusEnabled()) return null;
  const otherId = o.observer_user_id === userId ? o.report_owner_user_id : o.observer_user_id;
  if (!otherId) return null;
  try {
    const st = await helperStatus({ supa: supaAdmin, userId: otherId });
    return st?.level ? st : null;
  } catch (e) {
    console.warn("[bonus] helper status failed", e?.message ?? e);
    return null;
  }
}

async function getObservation(id) {
  const { data, error } = await supaAdmin.from("area_alert_observations")
    .select("id,report_id,observer_user_id,report_owner_user_id,observation_type,status")
    .eq("id", id).maybeSingle();
  if (error) throw error;
  return data || null;
}
function canAccess(o, userId) { return o && (o.observer_user_id === userId || o.report_owner_user_id === userId); }
async function ensureConversation(o) {
  let { data, error } = await supaAdmin.from("observation_conversations")
    .select("id,observation_id,report_id,report_owner_user_id,observer_user_id,created_at,updated_at")
    .eq("observation_id", o.id).maybeSingle();
  if (error) throw error;
  if (data) return data;
  const inserted = await supaAdmin.from("observation_conversations").insert({
    observation_id: o.id,
    report_id: o.report_id,
    report_owner_user_id: o.report_owner_user_id,
    observer_user_id: o.observer_user_id,
  }).select("id,observation_id,report_id,report_owner_user_id,observer_user_id,created_at,updated_at").single();
  if (inserted.error) {
    if (inserted.error.code === "23505") return ensureConversation(o);
    throw inserted.error;
  }
  return inserted.data;
}
router.post("/:observationId/open", requireUser, async (req, res) => {
  try {
    const userId = req.user?.id;
    const id = String(req.params.observationId || "").trim();
    const o = await getObservation(id);
    if (!canAccess(o, userId)) return res.status(404).json({ error: "OBSERVATION_NOT_FOUND" });
    return res.json({ ok: true, conversation: await ensureConversation(o) });
  } catch (e) { return res.status(500).json({ error: e?.message || "OBSERVATION_CHAT_OPEN_FAILED" }); }
});
router.get("/:observationId/messages", requireUser, async (req, res) => {
  try {
    const userId = req.user?.id;
    const id = String(req.params.observationId || "").trim();
    const o = await getObservation(id);
    if (!canAccess(o, userId)) return res.status(404).json({ error: "OBSERVATION_NOT_FOUND" });
    const conversation = await ensureConversation(o);
    const { data, error } = await supaAdmin.from("observation_messages")
      .select("id,conversation_id,sender_id,body,created_at")
      .eq("conversation_id", conversation.id).order("created_at", { ascending: true }).limit(500);
    if (error) throw error;
    // T1.9CS: the app words the "got it back?" question for the owner, with the pet's name if any.
    const role = userId === o.report_owner_user_id ? "OWNER" : "OBSERVER";
    let petName = null;
    if (role === "OWNER" && o.report_id) {
      const rep = await supaAdmin.from("reports").select("pet_name").eq("id", o.report_id).maybeSingle();
      petName = rep.error ? null : String(rep.data?.pet_name || "").trim().slice(0, 60) || null;
    }
    return res.json({ ok: true, conversation, messages: data || [], counterpart_helper: await counterpartHelper(o, userId), solved: await solvedState(o), role, pet_name: petName });
  } catch (e) { return res.status(500).json({ error: e?.message || "OBSERVATION_CHAT_LOAD_FAILED" }); }
});
router.post("/:observationId/messages", requireUser, async (req, res) => {
  try {
    const userId = req.user?.id;
    const id = String(req.params.observationId || "").trim();
    const body = String(req.body?.body || "").replace(/\s+/g, " ").trim();
    if (!body || body.length > 1000) return res.status(400).json({ error: "INVALID_MESSAGE" });
    const o = await getObservation(id);
    if (!canAccess(o, userId)) return res.status(404).json({ error: "OBSERVATION_NOT_FOUND" });
    // T1.9M: no messages when either side has blocked the other or an account is suspended.
    const otherId = userId === o.report_owner_user_id ? o.observer_user_id : o.report_owner_user_id;
    if (await isChatClosed(userId, otherId)) return res.status(403).json({ error: "CHAT_CLOSED" });
    const solved = await solvedState(o);
    if (solved?.closed) return res.status(403).json({ error: "CHAT_CLOSED_AFTER_SOLVED", closesAt: solved.closesAt });
    const conversation = await ensureConversation(o);
    const ins = await supaAdmin.from("observation_messages")
      .insert({ conversation_id: conversation.id, sender_id: userId, body })
      .select("id,conversation_id,sender_id,body,created_at").single();
    if (ins.error) throw ins.error;
    await supaAdmin.from("observation_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversation.id);
    const otherUserId = userId === o.report_owner_user_id ? o.observer_user_id : o.report_owner_user_id;
    await notifyUser({
      userId: otherUserId,
      type: "OBSERVATION_MESSAGE",
      entityType: "observation",
      entityId: o.id,
      titles: localizedPair("push.observationMessage.title"),
      bodies: localizedPair("push.observationMessage.body"),
      data: { observationId: o.id, reportId: o.report_id },
    });
    return res.json({ ok: true, message: ins.data });
  } catch (e) { return res.status(500).json({ error: e?.message || "OBSERVATION_CHAT_SEND_FAILED" }); }
});
module.exports = router;
