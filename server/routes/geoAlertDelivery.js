"use strict";
const express = require("express");
const { roundedPoint } = require("../lib/roundedPoint");
const router = express.Router();
const { supaAdmin } = require("../supabaseClient");
const { requireUser } = require("../mw/auth");
const { dispatchAreaAlertCampaign } = require("../lib/geoAlertDispatch");
const { getAreaAlertAccess } = require("../lib/areaAlertAccess");
const { publicPhotoUrls } = require("../lib/publicReadiness");

const testUsers = () => new Set(String(process.env.GEO_ALERT_TEST_USER_IDS || "").split(",").map(x => x.trim()).filter(Boolean));
const testEnabled = () => String(process.env.GEO_ALERT_TEST_MODE || "").toLowerCase() === "true";

async function ownedCampaign(campaignId, userId) {
  const { data, error } = await supaAdmin.from("geo_alert_campaigns")
    .select("id,user_id,report_id,status,starts_at,ends_at")
    .eq("id", campaignId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

// T1.9FE: why this alert reached the viewer. Each place of the alert with a rounded middle (about
// 1 km, like mapCenter) and a circle wide enough to cover it, and the viewer's own area that it
// reaches. The exact places never leave the server.
const ROUNDING_MARGIN_M = 800;
async function viewerPlaces(campaignId, userId) {
  const { data, error } = await supaAdmin.rpc("geo_alert_viewer_places", { p_campaign_id: campaignId, p_user_id: userId });
  if (error) throw error;
  const rows = Array.isArray(data) ? data : [];
  const places = rows
    .map((r) => {
      const center = roundedPoint(r.center_lat, r.center_lng);
      if (!center) return null;
      const reach = Math.round(Number(r.extent_m) || 0);
      return { index: Number(r.place_index) || 0, center, radiusM: reach + ROUNDING_MARGIN_M, hit: !!r.watch_area_id };
    })
    .filter(Boolean);
  if (!places.length) return null;
  const hit = rows.find((r) => r.watch_area_id);
  const lat = Number(hit?.watch_lat);
  const lng = Number(hit?.watch_lng);
  const area = hit
    ? {
        name: hit.watch_area_name || null,
        sourceType: hit.watch_source_type || null,
        circle: hit.watch_lat != null && Number.isFinite(lat) && Number.isFinite(lng)
          ? { latitude: lat, longitude: lng, radiusM: Number(hit.watch_radius_m) || 0 }
          : null,
      }
    : null;
  return { places, area };
}

router.get("/:campaignId/estimate", requireUser, async (req, res) => {
  try {
    const campaign = await ownedCampaign(String(req.params.campaignId), req.user.id);
    if (!campaign) return res.status(404).json({ error: "CAMPAIGN_NOT_FOUND" });
    const { data, error } = await supaAdmin.rpc("refresh_geo_alert_estimate", { p_campaign_id: campaign.id });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return res.json({ ok: true, campaignId: campaign.id, eligibleUsers: row?.eligible_users || 0, eligibleInstallations: row?.eligible_installations || 0 });
  } catch (e) { return res.status(500).json({ error: e?.message || "ESTIMATE_FAILED" }); }
});

router.post("/:campaignId/test-dispatch", requireUser, async (req, res) => {
  try {
    if (!testEnabled() || !testUsers().has(req.user.id)) return res.status(403).json({ error: "GEO_ALERT_TEST_NOT_ALLOWED" });
    const campaign = await ownedCampaign(String(req.params.campaignId || "").trim(), req.user.id);
    if (!campaign) return res.status(404).json({ error: "CAMPAIGN_NOT_FOUND" });
    const result = await dispatchAreaAlertCampaign(campaign.id);
    if (!result.ok) return res.status(409).json(result);
    return res.json(result);
  } catch (e) {
    return res.status(500).json({ error: e?.message || "AREA_ALERT_TEST_DISPATCH_FAILED" });
  }
});

router.get("/:campaignId/view", requireUser, async (req, res) => {
  try {
    const campaignId = String(req.params.campaignId || "").trim();
    const access = await getAreaAlertAccess(campaignId, req.user.id);
    if (!access.allowed) return res.status(404).json({ error: "AREA_ALERT_NOT_AVAILABLE" });

    const { data: campaign, error } = await supaAdmin
      .from("geo_alert_campaigns")
      .select("id,status,radius_m,area_sq_km,starts_at,ends_at,report_id,reports(id,title,category,subcategory_key,color,brand,description,location_label,status,lat,lng,hidden_at)")
      .eq("id", campaignId)
      .maybeSingle();
    if (error) throw error;
    if (!campaign) return res.status(404).json({ error: "AREA_ALERT_NOT_AVAILABLE" });
    // T1.9AC: the observation map starts in the alert area. Only a rounded point (about 1 km)
    // leaves the server; the exact place of the lost case stays private.
    const report = campaign.reports || null;
    // T1.9AY: a hidden case is not shown to people who got the alert.
    if (report?.hidden_at) return res.status(404).json({ error: "AREA_ALERT_NOT_AVAILABLE" });
    if (report) delete report.hidden_at;
    const mapCenter = roundedPoint(report?.lat, report?.lng);
    if (report) {
      delete report.lat;
      delete report.lng;
    }
    // T1.9EV: the photos people may see (checked, not held), so the case is recognised.
    const photos = report?.id ? await publicPhotoUrls(supaAdmin, report.id).catch(() => []) : [];
    // T1.9FE: a failed lookup only leaves the explanation out; the alert still opens.
    const why = await viewerPlaces(campaign.id, req.user.id).catch((e) => {
      console.error("[area-alert-view][why-failed]", { campaignId: campaign.id, error: e?.message || String(e) });
      return null;
    });
    return res.json({ ok: true, campaign, mapCenter, photos, why, recipientStatus: access.recipientStatus });
  } catch (e) {
    return res.status(500).json({ error: e?.message || "AREA_ALERT_VIEW_FAILED" });
  }
});

router.post("/receipts/check", requireUser, async (req, res) => {
  try {
    if (!testEnabled() || !testUsers().has(req.user.id)) return res.status(403).json({ error: "GEO_ALERT_TEST_NOT_ALLOWED" });
    const { data: logs, error } = await supaAdmin.from("push_delivery_log")
      .select("id,expo_ticket_id,expo_push_token,campaign_id")
      .eq("status", "TICKET_OK").is("receipt_checked_at", null).not("expo_ticket_id", "is", null).limit(300);
    if (error) throw error;
    if (!logs?.length) return res.json({ ok: true, checked: 0 });
    const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ ids: logs.map(x => x.expo_ticket_id) }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ error: "EXPO_RECEIPT_FAILED", details: body });
    let disabled = 0;
    for (const log of logs) {
      const receipt = body?.data?.[log.expo_ticket_id];
      if (!receipt) continue;
      const errorCode = receipt?.details?.error || null;
      const delivered = receipt.status === "ok";
      await supaAdmin.from("push_delivery_log").update({
        receipt_status: delivered ? "DELIVERED" : "ERROR",
        receipt_checked_at: new Date().toISOString(),
        status: delivered ? "DELIVERED" : "RECEIPT_ERROR",
        error_code: errorCode,
        error_message: receipt?.message || null,
        updated_at: new Date().toISOString(),
      }).eq("id", log.id);
      if (errorCode === "DeviceNotRegistered") {
        disabled++;
        await supaAdmin.from("push_installations").update({ active:false, disabled_at:new Date().toISOString(), disabled_reason:"DEVICE_NOT_REGISTERED", updated_at:new Date().toISOString() }).eq("expo_push_token", log.expo_push_token);
      }
      if (log.campaign_id) await supaAdmin.from("geo_alert_recipients").update({ status: delivered ? "DELIVERED" : "RECEIPT_ERROR", updated_at:new Date().toISOString() }).eq("campaign_id", log.campaign_id).eq("expo_push_token", log.expo_push_token);
    }
    return res.json({ ok:true, checked:logs.length, disabledTokens:disabled });
  } catch (e) { return res.status(500).json({ error:e?.message || "RECEIPT_CHECK_FAILED" }); }
});

module.exports = router;
