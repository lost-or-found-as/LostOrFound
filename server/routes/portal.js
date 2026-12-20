"use strict";
// T1.9FH: serves the business portal (server/portal) under /portal, hidden behind
// ORG_PORTAL_ENABLED like /org. /portal/config hands the browser the public Supabase URL and the
// public (anon) key; the service key never leaves the server.
const path = require("path");
const express = require("express");

const router = express.Router();
const enabled = () => String(process.env.ORG_PORTAL_ENABLED || "").toLowerCase() === "true";

router.use((req, res, next) => {
  if (!enabled()) return res.status(404).json({ error: "NOT_FOUND" });
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", "no-store");
  return next();
});

router.get("/config", (_req, res) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return res.status(503).json({ error: "PORTAL_NOT_CONFIGURED" });
  return res.json({ supabaseUrl, anonKey });
});

router.use(express.static(path.join(__dirname, "..", "portal"), { index: "index.html", dotfiles: "deny" }));

module.exports = router;
