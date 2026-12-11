"use strict";
// T1.9DP: where people drop off in registration. Counts only (day, flow, step): no user, no device.
const FLOWS = Object.freeze(["register_lost", "register_found"]);
const STEPS = Object.freeze(["open", "what", "where", "submit", "missing", "done", "fail"]);

function validEvent(body) {
  const flow = String(body?.flow || "");
  const step = String(body?.step || "");
  return FLOWS.includes(flow) && STEPS.includes(step) ? { flow, step } : null;
}

async function bumpFunnel(supa, { flow, step }, log = console) {
  try {
    const r = await supa.rpc("bump_funnel", { p_flow: flow, p_step: step });
    if (r.error && !/bump_funnel/.test(String(r.error.message || ""))) log.warn?.("[funnel] bump failed", r.error.message);
    return !r.error;
  } catch (e) {
    log.warn?.("[funnel] bump failed", e?.message ?? e);
    return false;
  }
}

/** Yesterday's and today's counts by flow: { register_lost: { open: 3, … }, … }. */
async function loadFunnel(supa, sinceDay) {
  const r = await supa.from("funnel_daily").select("flow,step,count").gte("day", sinceDay);
  if (r.error) return null;
  const out = {};
  for (const row of r.data || []) {
    out[row.flow] = out[row.flow] || {};
    out[row.flow][row.step] = (out[row.flow][row.step] || 0) + Number(row.count || 0);
  }
  return out;
}

module.exports = { FLOWS, STEPS, validEvent, bumpFunnel, loadFunnel };
