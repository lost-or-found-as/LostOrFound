"use strict";
const { Router } = require("express");
const { supaAdmin } = require("../supabaseClient");
const { requireUser, requireUserOrGuest } = require("../mw/auth");
const { stripJpegMetadata } = require("../lib/jpegMetadata");
const { moderateImageRow } = require("../lib/imageModeration");
const { notifyImageHeld } = require("../lib/adminAlert");
const { loadLockedUntil } = require("../lib/publicReadiness");
const router = Router();

async function stripStoredImageMetadata(dbPath, reportId) {
  const [bucket, ...rest] = String(dbPath).split("/");
  const objectPath = rest.join("/");
  try {
    const { data: blob, error } = await supaAdmin.storage.from(bucket).download(objectPath);
    if (error || !blob) throw error || new Error("IMAGE_DOWNLOAD_FAILED");
    const original = Buffer.from(await blob.arrayBuffer());
    const { buffer, removed, isJpeg } = stripJpegMetadata(original);
    if (!isJpeg || removed === 0) return;
    const { error: upErr } = await supaAdmin.storage
      .from(bucket)
      .upload(objectPath, buffer, { contentType: "image/jpeg", upsert: true });
    if (upErr) throw upErr;
    console.info("[report-images][metadata-removed]", { reportId, segments: removed });
  } catch (e) {
    // The app already re-encodes photos without metadata; log and keep the photo.
    console.warn("[report-images][metadata-strip-failed]", { reportId, errorMessage: e?.message || String(e) });
  }
}
router.post("/:id/images", requireUserOrGuest, async (req, res) => {
  try {
    const reportId=req.params.id; const {path,sort_order=0}=req.body||{}; const user=req.user;
    if (!path || typeof path!=="string") return res.status(400).json({error:"path required"});
    const prefix=`${process.env.BUCKET_REPORT_IMAGES || "report-images"}/reports/${reportId}/`;
    if (!path.startsWith(prefix)) return res.status(400).json({error:"Invalid image path"});
    const {data:report,error:rErr}=await supaAdmin.from("reports").select("id").eq("id",reportId).eq("user_id",user.id).maybeSingle();
    if (rErr || !report) return res.status(403).json({error:"Not allowed"});
    // T1.9ER: no new photos while an area alert or «Synlig i nærheten» is live.
    const lockedUntil = await loadLockedUntil(supaAdmin, reportId);
    if (lockedUntil) return res.status(409).json({ error: "CASE_LOCKED", lockedUntil });
    // T1.9L: remove GPS position and other hidden metadata before anyone can see the photo.
    await stripStoredImageMetadata(path, reportId);
    const {data,error}=await supaAdmin.from("report_images").insert({report_id:reportId,path,sort_order:Number(sort_order)||0,created_by:user.id}).select().single();
    if (error) return res.status(400).json({error:error.message});
    // T1.9AZ: check the photo before strangers can see it (in the background; the hourly job retries).
    void moderateImageRow(data, { supa: supaAdmin, notifyHeld: notifyImageHeld }).catch((e) => console.warn("[image-moderation] failed", e?.message || e));
    return res.json({image:data});
  } catch(e) { return res.status(500).json({error:e?.message ?? "Server error"}); }
});
// T1.9DA: the owner removes a stored photo while editing the case (on «Lagre endringer»).
router.post("/:id/images/remove", requireUser, async (req, res) => {
  try {
    const reportId = String(req.params.id || "");
    const path = String(req.body?.path || "");
    const prefix = `${process.env.BUCKET_REPORT_IMAGES || "report-images"}/reports/${reportId}/`;
    if (!path.startsWith(prefix) || path.includes("..")) return res.status(400).json({ error: "IMAGE_PATH_INVALID" });
    const { data: report, error: rErr } = await supaAdmin.from("reports").select("id").eq("id", reportId).eq("user_id", req.user.id).maybeSingle();
    if (rErr) throw rErr;
    if (!report) return res.status(403).json({ error: "NOT_ALLOWED" });
    // T1.9ER: while a campaign is live only a held photo (that nobody else sees) can be removed.
    const lockedUntil = await loadLockedUntil(supaAdmin, reportId);
    if (lockedUntil) {
      const { data: img, error: hErr } = await supaAdmin.from("report_images").select("moderation_status").eq("report_id", reportId).eq("path", path).maybeSingle();
      if (hErr) throw hErr;
      if (String(img?.moderation_status || "").toUpperCase() !== "HELD") return res.status(409).json({ error: "CASE_LOCKED", lockedUntil });
    }
    const { data: rows, error: dErr } = await supaAdmin.from("report_images").delete().eq("report_id", reportId).eq("path", path).select("id");
    if (dErr) throw dErr;
    if (!rows || !rows.length) return res.status(404).json({ error: "IMAGE_NOT_FOUND" });
    const [bucket, ...rest] = path.split("/");
    const { error: sErr } = await supaAdmin.storage.from(bucket).remove([rest.join("/")]);
    if (sErr) console.warn("[report-images][remove-file-failed]", { reportId, errorMessage: sErr.message });
    console.info("[report-images][removed]", { reportId });
    return res.json({ ok: true });
  } catch (e) {
    console.error("[report-images][remove-failed]", e?.message ?? e);
    return res.status(500).json({ error: "IMAGE_REMOVE_FAILED" });
  }
});
module.exports=router;
