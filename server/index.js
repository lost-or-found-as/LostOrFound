// C:\RN\RepairLostOrFound\server\index.js
"use strict";

const path = require("path");
const express = require("express");
const cors = require("cors");

// Load server/.env (not the repository root).
require("dotenv").config({ path: path.join(__dirname, ".env") });

// ---- Config ----
const PORT = Number(process.env.PORT || 4242);
// T1.9AD: the old Stripe test route is gone; payments run through the app stores (RevenueCat).

// T1.9D: error reporting to Sentry (no-op without SENTRY_DSN).
const { initSentry, sentryResponseMonitor, captureServerException } = require("./lib/sentry");
initSentry();
process.on("unhandledRejection", (reason) => {
  console.error("[server] unhandledRejection", reason);
  captureServerException(reason instanceof Error ? reason : new Error(String(reason)), { kind: "unhandledRejection" });
});

const { ipRateLimit } = require("./lib/rateLimits");
const { securityHeaders, originGuard } = require("./lib/securityHeaders");
const { clientIpInfo } = require("./lib/clientIp");
const app = express();
app.disable("x-powered-by");
// T1.9BN: security headers, and (when ORIGIN_SHARED_SECRET is set) only traffic through Cloudflare.
app.use(securityHeaders);
// T1.9CI: gzip for JSON and pages. Render warned on 30.11 that the team had used over 70 % of the
// 5 GB monthly bandwidth; app answers are JSON that shrink to about a fifth. The server still
// starts if the package is missing (install: npm install compression --prefix server).
try {
  app.use(require("compression")({ threshold: 1024 }));
  console.log("[BOOT] compression=on");
} catch {
  console.warn("[BOOT] compression=off (package missing)");
}
app.use(originGuard());
// T1.9BN: say once which header gives the caller's address (never the address itself).
let ipSourceLogged = false;
app.use((req, _res, next) => {
  if (!ipSourceLogged && req.path !== "/") {
    ipSourceLogged = true;
    const xffCount = String(req.headers["x-forwarded-for"] || "").split(",").filter((x) => x.trim()).length;
    console.log(`[client-ip] source=${clientIpInfo(req).source} xff_entries=${xffCount} cf_header=${req.headers["cf-connecting-ip"] ? "yes" : "no"}`);
  }
  next();
});
app.use(cors());
app.use(express.json({ limit: "1mb" }));
// T1.9L: stop request floods per address (300 per minute); per-user limits live in the routes.
app.use(ipRateLimit({ windowMs: 60 * 1000, max: 300 }));
app.use(sentryResponseMonitor);

// Simple request log
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Health/root
app.get("/", (_req, res) => res.json({ ok: true, message: "Server OK" }));

// T1.9AD: /__whoami (showed folders and process id) and /payment-sheet (unused Stripe route) removed.

// T1.9AE: RevenueCat webhook (no user session; checked with the shared Authorization header).
try {
  const revenueCatWebhookRoutes = require("./routes/revenueCatWebhook");
  app.use("/revenuecat", revenueCatWebhookRoutes);
  console.log("[BOOT] Mounted /revenuecat routes");
} catch (e) {
  console.warn("[BOOT] /revenuecat NOT mounted:", e?.message || e);
}

// ---- Mount /storage ----
try {
  const storageRoutes = require("./routes/storage");
  app.use("/storage", storageRoutes);
  console.log("[BOOT] Mounted /storage routes");
} catch (e) {
  console.warn("[BOOT] /storage NOT mounted. Reason:");
  console.warn(e?.stack || e?.message || e);
  app.use("/storage", (_req, res) => {
    res.status(503).json({
      ok: false,
      error: "Storage routes not configured on server",
      devError: process.env.NODE_ENV === "production" ? undefined : (e?.message || String(e)),
      hint:
        "Sjekk at server/routes/storage.js kan lastes og at server/.env har SUPABASE_URL + SUPABASE_SERVICE_ROLE",
    });
  });
}


// ---- Mount /notifications ----
try {
  const notificationsRoutes = require("./routes/notifications");
  app.use("/notifications", notificationsRoutes);
  console.log("[BOOT] Mounted /notifications routes");
} catch (e) {
  console.warn("[BOOT] /notifications NOT mounted:", e?.message ?? e);
}
// ---- Mount /reports ----
try {
  const reportsRoutes = require("./routes/reports");
  app.use("/reports", reportsRoutes);
  console.log("[BOOT] Mounted /reports routes");
} catch (e) {
  console.warn("[BOOT] /reports NOT mounted:", e?.message || e);
}

// ---- Mount /reports (mine/with-activity) ----
try {
  const reportsActivityRoutes = require("./routes/reportsActivity");
  app.use("/reports", reportsActivityRoutes);
  console.log("[BOOT] Mounted /reports mine/with-activity routes");
} catch (e) {
  console.warn("[BOOT] /reportsActivity NOT mounted:", e?.message || e);
}

// ---- Mount /report images ----
try {
  const reportImagesRoutes = require("./routes/reportImages");
  app.use("/reports", reportImagesRoutes);
  console.log("[BOOT] Mounted /reports/:id/images routes");
} catch (e) {
  console.warn("[BOOT] /reports/:id/images NOT mounted:", e?.message || e);
}

// ---- Mount /matches ----
try {
  const matchesRoutes = require("./routes/matches");
  app.use("/matches", matchesRoutes);
  console.log("[BOOT] Mounted /matches routes");
} catch (e) {
  console.warn("[BOOT] /matches NOT mounted:", e?.message || e);
}

// ---- Mount /report-commerce ----
try {
  const reportCommerceRoutes = require("./routes/reportCommerce");
  app.use("/report-commerce", reportCommerceRoutes);
  console.log("[BOOT] Mounted /report-commerce routes");
} catch (e) {
  console.warn("[BOOT] /report-commerce NOT mounted:", e?.message || e);
}

// ---- Mount /push ----
try {
  const pushRoutes = require("./routes/push");
  app.use("/push", pushRoutes);
  console.log("[BOOT] Mounted /push routes");
} catch (e) {
  console.warn("[BOOT] /push NOT mounted:", e?.message || e);
}

// ---- Mount /alert-areas ----
try {
  const alertAreasRoutes = require("./routes/alertAreas");
  app.use("/alert-areas", alertAreasRoutes);
  console.log("[BOOT] Mounted /alert-areas routes");
} catch (e) {
  console.warn("[BOOT] /alert-areas NOT mounted:", e?.message || e);
}

// ---- Mount /geo-alert-delivery ----
try {
  const geoAlertDeliveryRoutes = require("./routes/geoAlertDelivery");
  app.use("/geo-alert-delivery", geoAlertDeliveryRoutes);
  console.log("[BOOT] Mounted /geo-alert-delivery routes");
} catch (e) {
  console.warn("[BOOT] /geo-alert-delivery NOT mounted:", e?.message || e);
}

// ---- Mount /geo-alert-preview ----
try {
  const geoAlertPreviewRoutes = require("./routes/geoAlertPreview");
  app.use("/geo-alert-preview", geoAlertPreviewRoutes);
  console.log("[BOOT] Mounted /geo-alert-preview routes");
} catch (e) {
  console.warn("[BOOT] /geo-alert-preview NOT mounted:", e?.message || e);
}


// ---- Mount /observations ----
try {
  const observationRoutes = require("./routes/observations");
  app.use("/observations", observationRoutes);
  console.log("[BOOT] Mounted /observations routes");
} catch (e) {
  console.warn("[BOOT] /observations NOT mounted:", e?.message || e);
}

// ---- Mount /observation-chat ----
try {
  const observationChatRoutes = require("./routes/observationChat");
  app.use("/observation-chat", observationChatRoutes);
  console.log("[BOOT] Mounted /observation-chat routes");
} catch (e) {
  console.warn("[BOOT] /observation-chat NOT mounted:", e?.message || e);
}

// ---- Mount /account ----
try {
  const accountRoutes = require("./routes/account");
  app.use("/account", accountRoutes);
  console.log("[BOOT] Mounted /account routes");
} catch (e) {
  console.warn("[BOOT] /account NOT mounted:", e?.message || e);
}

// ---- Mount /legal (T1.9R: public privacy policy and terms) ----
try {
  const legalRoutes = require("./routes/legal");
  app.use("/legal", legalRoutes);
  console.log("[BOOT] Mounted /legal routes");
} catch (e) {
  console.warn("[BOOT] /legal NOT mounted:", e?.message || e);
}

// ---- Mount /auth (T1.9S: page after e-mail confirmation) ----
try {
  const authPageRoutes = require("./routes/authPages");
  app.use("/auth", authPageRoutes);
  console.log("[BOOT] Mounted /auth routes");
} catch (e) {
  console.warn("[BOOT] /auth NOT mounted:", e?.message || e);
}

// ---- Mount /app (T1.9FS: newest and oldest working app build) ----
try {
  const appVersionRoutes = require("./routes/appVersion");
  app.use("/app", appVersionRoutes);
  console.log("[BOOT] Mounted /app routes");
} catch (e) {
  console.warn("[BOOT] /app NOT mounted:", e?.message || e);
}

// ---- Mount /safety (T1.9M: report and block in chat) ----
try {
  const safetyRoutes = require("./routes/safety");
  app.use("/safety", safetyRoutes);
  console.log("[BOOT] Mounted /safety routes");
} catch (e) {
  console.warn("[BOOT] /safety NOT mounted:", e?.message || e);
}

// ---- Mount /s (T1.9AK: public page and poster for a shared lost report) ----
try {
  const shareRoutes = require("./routes/share");
  app.use("/s", shareRoutes);
  console.log("[BOOT] Mounted /s routes");
} catch (e) {
  console.warn("[BOOT] /s NOT mounted:", e?.message || e);
}

// ---- Mount /image-analysis (T1.9AI: photo suggestions in registration) ----
try {
  const imageAnalysisRoutes = require("./routes/imageAnalysis");
  app.use("/image-analysis", imageAnalysisRoutes);
  console.log("[BOOT] Mounted /image-analysis routes");
} catch (e) {
  console.warn("[BOOT] /image-analysis NOT mounted:", e?.message || e);
}

// ---- Mount /feedback (T1.9V: feedback from the app) ----
try {
  const feedbackRoutes = require("./routes/feedback");
  app.use("/feedback", feedbackRoutes);
  console.log("[BOOT] Mounted /feedback routes");
} catch (e) {
  console.warn("[BOOT] /feedback NOT mounted:", e?.message || e);
}

// ---- Mount /metrics (T1.9DP: registration drop-off counts, no personal data) ----
try {
  app.use("/metrics", require("./routes/metrics"));
  console.log("[BOOT] Mounted /metrics routes");
} catch (e) {
  console.warn("[BOOT] /metrics NOT mounted:", e?.message || e);
}

// ---- Mount /resolutions ----
try { const bonusRoutes=require("./routes/bonus"); app.use("/bonus",bonusRoutes); console.log("[BOOT] Mounted /bonus routes"); } catch(e){ console.warn("[BOOT] /bonus NOT mounted:",e?.message||e); }
try { const inboxRoutes=require("./routes/inbox"); app.use("/inbox",inboxRoutes); console.log("[BOOT] Mounted /inbox routes"); } catch(e){ console.warn("[BOOT] /inbox NOT mounted:",e?.message||e); }
try { const resolutionRoutes=require("./routes/resolutions"); app.use("/resolutions",resolutionRoutes); console.log("[BOOT] Mounted /resolutions routes"); } catch(e){ console.warn("[BOOT] /resolutions NOT mounted:",e?.message||e); }
// T1.9BP: control questions, handover code and thank-you cards.
try { const trustRoutes=require("./routes/trust"); app.use("/trust",trustRoutes); console.log("[BOOT] Mounted /trust routes"); } catch(e){ console.warn("[BOOT] /trust NOT mounted:",e?.message||e); }
// T1.9BS: QR tags (owner API) and the public tag pages behind the QR codes.
try { const tagRoutes=require("./routes/tags"); app.use("/tags",tagRoutes); console.log("[BOOT] Mounted /tags routes"); } catch(e){ console.warn("[BOOT] /tags NOT mounted:",e?.message||e); }
try { const tagPageRoutes=require("./routes/tagPages"); app.use("/t",tagPageRoutes); console.log("[BOOT] Mounted /t routes"); } catch(e){ console.warn("[BOOT] /t NOT mounted:",e?.message||e); }
// T1.9GV: «Mine dyr», pets registered in advance (owner only).
try { const petRoutes=require("./routes/pets"); app.use("/pets",petRoutes); console.log("[BOOT] Mounted /pets routes"); } catch(e){ console.warn("[BOOT] /pets NOT mounted:",e?.message||e); }
// T1.9BT: Live Activities on the lock screen (off unless LIVE_ACTIVITIES_ENABLED=true).
try { const liveRoutes=require("./routes/liveActivities"); app.use("/live-activities",liveRoutes); console.log("[BOOT] Mounted /live-activities routes"); } catch(e){ console.warn("[BOOT] /live-activities NOT mounted:",e?.message||e); }
// T1.9FG: business portal (hidden behind ORG_PORTAL_ENABLED).
try { const orgRoutes=require("./routes/org"); app.use("/org",orgRoutes); console.log("[BOOT] Mounted /org routes"); } catch(e){ console.warn("[BOOT] /org NOT mounted:",e?.message||e); }
try { const portalRoutes=require("./routes/portal"); app.use("/portal",portalRoutes); console.log("[BOOT] Mounted /portal"); } catch(e){ console.warn("[BOOT] /portal NOT mounted:",e?.message||e); }

// ---- Mount /geo ----
try {
  const geoRoutes = require("./routes/geo");
  app.use("/geo", geoRoutes);
  console.log("[BOOT] Mounted /geo routes");
} catch (e) {
  console.warn("[BOOT] /geo NOT mounted:", e?.message || e);
}

app.listen(PORT, () => {
  console.log(`Server running on http://127.0.0.1:${PORT}`);
  // T1.9AO: nightly deletion of old cases (RETENTION_PURGE_MODE: report by default, delete, off).
  const { scheduleRetention, retentionMode } = require("./lib/retentionPurge");
  const { supaAdmin } = require("./supabaseClient");
  const { deleteOwnedReport } = require("./routes/reports");
  scheduleRetention({ deps: { supa: supaAdmin, deleteOwnedReport, log: console } });
  console.log(`[BOOT] retention=${retentionMode()}`);
  // T1.9AS: pending bonus for registered finds becomes valid after 24 hours (checked hourly).
  const { scheduleBonusMaintenance, bonusEnabled } = require("./lib/helperBonus");
  scheduleBonusMaintenance({ supa: supaAdmin, log: console });
  console.log(`[BOOT] helperBonus=${bonusEnabled() ? "on" : "off"}`);
  // T1.9AZ: photos are checked before strangers see them (after upload, and hourly for the rest).
  const { scheduleImageModeration, moderationEnabled } = require("./lib/imageModeration");
  const { notifyImageHeld } = require("./lib/adminAlert");
  scheduleImageModeration({ supa: supaAdmin, log: console, notifyHeld: notifyImageHeld });
  console.log(`[BOOT] imageModeration=${moderationEnabled() ? "on" : "off"}`);
  // T1.9GU: the photos of two animal cases in a match are compared once (a hint for both parties).
  const { schedulePhotoSimilarity, similarityEnabled } = require("./lib/photoSimilarity");
  schedulePhotoSimilarity({ supa: supaAdmin, log: console });
  console.log(`[BOOT] photoSimilarity=${similarityEnabled() ? "on" : "off"}`);
  // T1.9CG: push for new possible matches (every 5 minutes, with the push rules).
  const { scheduleMatchPush } = require("./lib/matchPush");
  const { deliverPush } = require("./lib/userNotify");
  scheduleMatchPush({ supa: supaAdmin, deliverPush, log: console });
  console.log("[BOOT] matchPush=on");
  // T1.9CN: the owner's morning report by e-mail (07:00 Oslo time, when switched on).
  const { scheduleDailyReport, reportEnabled } = require("./lib/dailyReport");
  scheduleDailyReport({ supa: supaAdmin });
  // T1.9DL: Sunday evening status for open lost cases.
  require("./lib/caseStats").scheduleWeeklyStatus({ supa: supaAdmin, log: console });
  console.log(`[BOOT] dailyReport=${reportEnabled() ? "on" : "off"}`);
  // T1.9BT: Live Activities are recounted every 15 minutes while switched on.
  const { scheduleLiveActivities, liveActivitiesEnabled } = require("./lib/liveActivities");
  const { apnsConfigured } = require("./lib/apns");
  scheduleLiveActivities({ supa: supaAdmin, log: console });
  console.log(`[BOOT] liveActivities=${liveActivitiesEnabled() ? "on" : "off"} apns=${apnsConfigured() ? "configured" : "missing"}`);
  console.log(`[BOOT] cwd=${process.cwd()}`);
  console.log(`[BOOT] serverDir=${__dirname}`);
});
