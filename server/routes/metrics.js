"use strict";
// T1.9DP: POST /metrics/funnel { flow, step }. Public on purpose: registration starts before anyone
// is signed in. It stores a count only (no user, no device, no address), accepts known values
// only, and the global IP rate limit applies.
const express = require("express");
const { supaAdmin } = require("../supabaseClient");
const { validEvent, bumpFunnel } = require("../lib/funnel");

const router = express.Router();

router.post("/funnel", async (req, res) => {
  const event = validEvent(req.body);
  if (!event) return res.status(400).json({ error: "FUNNEL_EVENT_INVALID" });
  void bumpFunnel(supaAdmin, event);
  return res.status(204).end();
});

module.exports = router;
