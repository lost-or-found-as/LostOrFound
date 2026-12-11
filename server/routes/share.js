"use strict";
// T1.9AK: public page and poster for a shared lost report (no sign-in).
//   GET /s/:token          the page (?lang=no|en; otherwise the browser's language)
//   GET /s/:token/poster   an A4 poster with a QR code to the page
//   GET/POST /s/:token/report  T1.9AY: report the case (no sign-in; one per visitor per day)
// T1.9AY: a hidden case shows the closed page; only photos that passed the check (T1.9AZ) are shown.
// A token that does not exist, a report that is closed, deleted or no longer shared: the
// "case is closed" page (status 404 or 410), which says nothing about the report.
const express = require("express");
const { supaAdmin } = require("../supabaseClient");
const { pickLanguage } = require("../lib/pageLanguage");
const { renderSharePage, renderClosedPage, renderPoster, renderReportForm, renderReportThanks, renderHomePage, shareText, isAnimal } = require("../lib/sharePage");
const shareCard = require("../lib/shareCard");
const contentReports = require("../lib/contentReports");
const { notifyAdminsContent, notifyOwnerHidden } = require("../lib/adminAlert");
const { splitImagePath, firstImagePathByReport } = require("../lib/reportThumbnails");
const { clientIp } = require("../lib/clientIp");
const { message } = require("../lib/messages");

const router = express.Router();
const TOKEN_RE = /^[A-Za-z0-9_-]{16,40}$/;
const PHOTO_TTL_SECONDS = 60 * 60;
const SHARE_COLUMNS = "id, type, status, category, subcategory_key, subcategory_custom, color, brand, occurred_at, location_label, description, pet_name, pet_breed, pet_temperament, deleted_at, closed_at, hidden_at, solved_at";
const SHARE_COLUMNS_OLD = SHARE_COLUMNS.replace(", solved_at", "");

function publicBase(req) {
  const configured = String(process.env.PUBLIC_API_URL || "").replace(/\/+$/, "");
  return configured || `https://${req.get("host")}`;
}

async function sharedReport(token) {
  if (!TOKEN_RE.test(String(token || ""))) return null;
  let q = await supaAdmin.from("reports").select(SHARE_COLUMNS).eq("share_token", token).maybeSingle();
  // Before the T1.9CJ migration solved_at is missing: read without it.
  if (q.error && /solved_at/.test(String(q.error.message || ""))) q = await supaAdmin.from("reports").select(SHARE_COLUMNS_OLD).eq("share_token", token).maybeSingle();
  if (q.error) throw q.error;
  return q.data || null;
}

// T1.9BR: a found animal can be shared too.
const isOpen = (r) =>
  r && (r.type === "LOST" || (r.type === "FOUND" && isAnimal(r))) && r.status === "ACTIVE" && !r.deleted_at && !r.closed_at && !r.hidden_at;

// T1.9CJ: a solved case («Kom hjem») keeps its link, for the good news.
const isHome = (r) => r && !!r.solved_at && !r.deleted_at && !r.hidden_at;
const shareKind = (r) => (isOpen(r) ? (r.type === "FOUND" ? "FOUND" : "LOST") : isHome(r) ? "HOME" : null);

/** The first checked photo as a data URI for the share picture (at most 6 MB), or null. */
async function photoDataUri(reportId) {
  try {
    const { data, error } = await supaAdmin.from("report_images").select("id, report_id, path, sort_order").eq("report_id", reportId).eq("moderation_status", "OK");
    if (error) throw error;
    const split = splitImagePath(firstImagePathByReport(data).get(reportId));
    if (!split) return null;
    const ext = String(split.objectPath.split(".").pop() || "").toLowerCase();
    const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    const file = await supaAdmin.storage.from(split.bucket).download(split.objectPath);
    if (file.error || !file.data) return null;
    const buf = Buffer.from(await file.data.arrayBuffer());
    if (buf.length > 6 * 1024 * 1024) return null;
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch (e) {
    console.warn("[share] card photo failed", e?.message || e);
    return null;
  }
}

function ogFor(req, report, lang, kind) {
  const base = `${publicBase(req)}/s/${encodeURIComponent(req.params.token)}`;
  const t = shareText(report, lang, kind);
  // The picture changes when the case is solved; otherwise Facebook keeps its copy.
  const stamp = report.solved_at ? "home" : "open";
  return {
    title: `${t.kicker}: ${t.heading}`,
    description: [t.meta, t.ask].filter(Boolean).join(". "),
    url: `${base}?lang=${lang}`,
    image: `${base}/card.png?lang=${lang}&v=${stamp}`,
  };
}

async function photoUrl(reportId) {
  try {
    // T1.9AZ: only photos that passed the check reach the public page and poster.
    const { data, error } = await supaAdmin.from("report_images").select("id, report_id, path, sort_order").eq("report_id", reportId).eq("moderation_status", "OK");
    if (error) throw error;
    const path = firstImagePathByReport(data).get(reportId);
    const split = splitImagePath(path);
    if (!split) return null;
    const { data: signed, error: signError } = await supaAdmin.storage.from(split.bucket).createSignedUrl(split.objectPath, PHOTO_TTL_SECONDS);
    if (signError) throw signError;
    return signed?.signedUrl || null;
  } catch (e) {
    console.warn("[share] photo failed", e?.message || e);
    return null;
  }
}

async function qrSvg(url) {
  try {
    // Loaded on use: the page works without it, only the poster's QR code needs it.
    const QRCode = require("qrcode");
    return await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  } catch (e) {
    console.warn("[share] QR code failed", e?.message || e);
    return null;
  }
}

function send(res, status, html) {
  res.status(status);
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex");
  res.set("Referrer-Policy", "no-referrer");
  return res.send(html);
}

router.get("/:token", async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    if (isHome(report) && !isOpen(report)) {
      return send(res, 200, renderHomePage({ report, lang, photoUrl: await photoUrl(report.id), og: ogFor(req, report, lang, "HOME") }));
    }
    if (!isOpen(report)) return send(res, report ? 410 : 404, renderClosedPage({ lang }));
    // T1.9DL: a person (not a link preview or bot) opened the shared page.
    const caseStats = require("../lib/caseStats");
    const ua = req.header("User-Agent");
    if (!caseStats.isBot(ua)) void caseStats.bumpStat(supaAdmin, { reportId: report.id, kind: "link_open", viewer: caseStats.visitorKey(clientIp(req), ua) });
    const base = publicBase(req);
    const html = renderSharePage({
      og: ogFor(req, report, lang, shareKind(report)),
      report,
      lang,
      photoUrl: await photoUrl(report.id),
      posterUrl: `${base}/s/${encodeURIComponent(req.params.token)}/poster?lang=${lang}`,
      reportUrl: `${base}/s/${encodeURIComponent(req.params.token)}/report?lang=${lang}`,
    });
    return send(res, 200, html);
  } catch (e) {
    console.error("[share] page failed", e?.message || e);
    return send(res, 500, renderClosedPage({ lang }));
  }
});

// T1.9DM: the Stories picture (PNG 1080 × 1920) with a QR code to the page.
router.get("/:token/story.png", async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    const kind = shareKind(report);
    if (!kind) return res.status(404).end();
    const key = `story:${req.params.token}:${lang}:${kind}`;
    let png = shareCard.cacheGet(key);
    if (!png) {
      const t = shareText(report, lang, kind);
      let qr = null;
      try {
        qr = await require("qrcode").toDataURL(`${publicBase(req)}/s/${encodeURIComponent(req.params.token)}?lang=${lang}`, { margin: 1, width: 440, errorCorrectionLevel: "M" });
      } catch (e) {
        console.warn("[share] story QR failed", e?.message || e);
      }
      const scan = message(lang, kind === "HOME" ? "share.story.scanHome" : "share.story.scan");
      png = shareCard.renderPng(shareCard.storySvg({ kind, ...t, scan, photo: await photoDataUri(report.id), qr }), shareCard.SW);
      if (!png) return res.status(503).end();
      shareCard.cacheSet(key, png);
    }
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "public, max-age=3600");
    res.set("X-Robots-Tag", "noindex");
    return res.send(png);
  } catch (e) {
    console.error("[share] story failed", e?.message || e);
    return res.status(500).end();
  }
});

// T1.9CJ: the share picture (PNG 1200 × 630) that Facebook shows with the link.
router.get("/:token/card.png", async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    const kind = shareKind(report);
    if (!kind) return res.status(404).end();
    const key = `${req.params.token}:${lang}:${kind}`;
    let png = shareCard.cacheGet(key);
    if (!png) {
      const t = shareText(report, lang, kind);
      png = shareCard.renderPng(shareCard.cardSvg({ kind, ...t, photo: await photoDataUri(report.id) }));
      if (!png) return res.status(503).end();
      shareCard.cacheSet(key, png);
    }
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "public, max-age=3600");
    res.set("X-Robots-Tag", "noindex");
    return res.send(png);
  } catch (e) {
    console.error("[share] card failed", e?.message || e);
    return res.status(500).end();
  }
});

router.get("/:token/poster", async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    if (!isOpen(report)) return send(res, report ? 410 : 404, renderClosedPage({ lang }));
    const pageUrl = `${publicBase(req)}/s/${encodeURIComponent(req.params.token)}`;
    const html = renderPoster({ report, lang, photoUrl: await photoUrl(report.id), pageUrl, qrSvg: await qrSvg(pageUrl) });
    return send(res, 200, html);
  } catch (e) {
    console.error("[share] poster failed", e?.message || e);
    return send(res, 500, renderClosedPage({ lang }));
  }
});

router.get("/:token/report", async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    if (!isOpen(report)) return send(res, report ? 410 : 404, renderClosedPage({ lang }));
    const base = `${publicBase(req)}/s/${encodeURIComponent(req.params.token)}`;
    return send(res, 200, renderReportForm({ lang, action: `${base}/report?lang=${lang}`, backUrl: `${base}?lang=${lang}` }));
  } catch (e) {
    console.error("[share] report form failed", e?.message || e);
    return send(res, 500, renderClosedPage({ lang }));
  }
});

router.post("/:token/report", express.urlencoded({ extended: false, limit: "4kb" }), async (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  try {
    const report = await sharedReport(req.params.token);
    if (!report) return send(res, 404, renderClosedPage({ lang }));
    const input = contentReports.normalizeContentReport(req.body);
    if (!input.ok) return send(res, 400, renderClosedPage({ lang }));
    await contentReports.recordContentReport({
      supa: supaAdmin,
      reportId: report.id,
      reporterKey: contentReports.visitorKey(clientIp(req)),
      source: "SHARE_PAGE",
      reason: input.reason,
      comment: input.comment,
      notify: { owner: notifyOwnerHidden, admins: notifyAdminsContent },
    });
    return send(res, 200, renderReportThanks({ lang }));
  } catch (e) {
    console.error("[share] report failed", e?.message || e);
    return send(res, 500, renderClosedPage({ lang }));
  }
});

module.exports = router;
