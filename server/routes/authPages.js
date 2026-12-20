"use strict";
// T1.9S: page shown after the e-mail confirmation link (Supabase Site URL points here).
//   GET /auth/confirmed?lang=no|en   (no sign-in; the browser's language decides without ?lang)
//   GET /auth/providers              T1.9CE: which extra sign-in buttons the app may show
//                                    ({ vipps }), so Vipps can be switched on without a new build.
// When the link is used or expired, Supabase adds #error=… and the page shows that instead.
const express = require("express");
const fs = require("fs");
const path = require("path");
const { pickLanguage } = require("../lib/pageLanguage");

const router = express.Router();
const pages = {
  no: fs.readFileSync(path.join(__dirname, "..", "legal", "confirmed.no.html"), "utf8"),
  en: fs.readFileSync(path.join(__dirname, "..", "legal", "confirmed.en.html"), "utf8"),
};

// T1.9FL: the password reset link lands here (https), and the page opens the app with a button.
// E-mail apps on Android often stay on a blank page when the link redirects straight to
// lostorfound://, so the user never reached «new password».
const resetPages = {
  no: fs.readFileSync(path.join(__dirname, "..", "legal", "reset.no.html"), "utf8"),
  en: fs.readFileSync(path.join(__dirname, "..", "legal", "reset.en.html"), "utf8"),
};
router.get("/reset", (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  res.set("X-Robots-Tag", "noindex");
  res.set("Content-Language", lang === "no" ? "nb" : "en");
  return res.send(resetPages[lang]);
});

router.get("/confirmed", (req, res) => {
  const lang = pickLanguage(req.query.lang, req.header("Accept-Language"));
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "no-store");
  res.set("Content-Language", lang === "no" ? "nb" : "en");
  return res.send(pages[lang]);
});

// T1.9CE: Vipps Login stays hidden until the Vipps agreement and the Supabase provider
// (custom:vipps) are in place and VIPPS_LOGIN_ENABLED=true is set on Render.
router.get("/providers", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  return res.json({ vipps: String(process.env.VIPPS_LOGIN_ENABLED || "").trim() === "true" });
});

module.exports = router;
