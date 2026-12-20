"use strict";
// T1.9FG: the business portal's server routes, first part (hidden behind ORG_PORTAL_ENABLED).
//   GET  /org/me                       the signed-in user's organizations
//   POST /org                          create an organization (Lost or Found admin only)
//   GET  /org/:orgId/members           members (any member)
//   POST /org/:orgId/invites           invite a colleague by e-mail (organization admin)
//   POST /org/invites/accept           accept an invitation (signed-in user with that e-mail)
//   GET  /org/:orgId/reports           the organization's found cases with portal status
const express = require("express");
const { supaAdmin } = require("../supabaseClient");
const { requireUser } = require("../mw/auth");
const { requireAdmin, adminAccess } = require("../mw/admin");
const orgs = require("../lib/orgs");

const router = express.Router();

const enabled = () => String(process.env.ORG_PORTAL_ENABLED || "").toLowerCase() === "true";
// The portal's address, e.g. https://<api host>/portal while it is hidden.
const portalUrl = () => String(process.env.ORG_PORTAL_URL || "https://api.lostorfound.app/portal").replace(/\/+$/, "");

// Hidden: without the flag the routes do not exist.
router.use((req, res, next) => (enabled() ? next() : res.status(404).json({ error: "NOT_FOUND" })));

const fail = (res, e, fallback) => {
  if (e?.status && e?.code) return res.status(e.status).json({ error: e.code });
  console.error(`[org] ${fallback}`, e?.code || "", e?.message || e);
  return res.status(500).json({ error: fallback });
};

router.get("/me", requireUser, async (req, res) => {
  try {
    return res.json({
      organizations: await orgs.membershipsFor(supaAdmin, req.user.id),
      // Only Lost or Found's own admins create organizations (the portal shows the form to them).
      platformAdmin: adminAccess(req.user.id, req.authAal) === "ok",
    });
  } catch (e) {
    return fail(res, e, "ORG_LOAD_FAILED");
  }
});

router.post("/", requireUser, requireAdmin, async (req, res) => {
  try {
    const adminUserId = /^[0-9a-f-]{36}$/i.test(String(req.body?.adminUserId || "")) ? req.body.adminUserId : req.user.id;
    const org = await orgs.createOrganization(supaAdmin, { name: req.body?.name, kind: req.body?.kind, adminUserId, createdBy: req.user.id });
    return res.status(201).json({ organization: { id: org.id, name: org.name, kind: org.kind } });
  } catch (e) {
    return fail(res, e, "ORG_CREATE_FAILED");
  }
});

router.post("/invites/accept", requireUser, async (req, res) => {
  try {
    const result = await orgs.acceptInvite(supaAdmin, { token: req.body?.token, userId: req.user.id, userEmail: req.user.email });
    return res.json({ ok: true, ...result });
  } catch (e) {
    return fail(res, e, "INVITE_ACCEPT_FAILED");
  }
});

router.get("/:orgId/members", requireUser, orgs.requireOrgMember(), async (req, res) => {
  try {
    const { data, error } = await supaAdmin
      .from("organization_members")
      .select("id, user_id, role, display_name, created_at")
      .eq("organization_id", req.org.id)
      .order("created_at", { ascending: true });
    if (error) throw error;
    const ids = (data || []).map((m) => m.user_id);
    const { data: profiles } = ids.length ? await supaAdmin.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    const names = new Map((profiles || []).map((p) => [p.id, p.display_name]));
    return res.json({
      members: (data || []).map((m) => ({ id: m.id, role: m.role, name: m.display_name || names.get(m.user_id) || null, you: m.user_id === req.user.id })),
    });
  } catch (e) {
    return fail(res, e, "ORG_MEMBERS_FAILED");
  }
});

router.post("/:orgId/invites", requireUser, orgs.requireOrgMember({ role: "ADMIN" }), async (req, res) => {
  try {
    const invite = await orgs.createInvite(supaAdmin, { orgId: req.org.id, email: req.body?.email, role: req.body?.role, createdBy: req.user.id });
    // The token is shown once, in the link; it is never stored in plain text.
    return res.status(201).json({ invite: { id: invite.id, email: invite.email, role: invite.role, expiresAt: invite.expiresAt, link: `${portalUrl()}/#/invite/${invite.token}` } });
  } catch (e) {
    return fail(res, e, "INVITE_CREATE_FAILED");
  }
});

router.get("/:orgId/reports", requireUser, orgs.requireOrgMember(), async (req, res) => {
  try {
    let query = supaAdmin
      .from("reports")
      .select("id, title, category, subcategory_key, color, brand, location_label, occurred_at, created_at, status, visible_until, closed_at, registered_by")
      .eq("user_id", req.org.account_user_id)
      .eq("type", "FOUND")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(300);
    const q = String(req.query.q || "").replace(/[%,()]/g, " ").trim().slice(0, 60);
    if (q) query = query.or(`title.ilike.%${q}%,location_label.ilike.%${q}%,brand.ilike.%${q}%`);
    const { data, error } = await query;
    if (error) throw error;
    const reports = data || [];
    const ids = reports.map((r) => r.id);
    const { data: matchRows } = ids.length
      ? await supaAdmin.from("matches").select("found_id").in("found_id", ids)
      : { data: [] };
    const counts = new Map();
    for (const m of matchRows || []) counts.set(m.found_id, (counts.get(m.found_id) || 0) + 1);
    const byIds = [...new Set(reports.map((r) => r.registered_by).filter(Boolean))];
    const { data: people } = byIds.length
      ? await supaAdmin.from("organization_members").select("user_id, display_name").eq("organization_id", req.org.id).in("user_id", byIds)
      : { data: [] };
    const { data: profiles } = byIds.length ? await supaAdmin.from("profiles").select("id, display_name").in("id", byIds) : { data: [] };
    const nameOf = new Map((profiles || []).map((p) => [p.id, p.display_name]));
    for (const p of people || []) if (p.display_name) nameOf.set(p.user_id, p.display_name);
    const wanted = String(req.query.status || "").toUpperCase();
    const out = reports
      .map((r) => {
        const matchCount = counts.get(r.id) || 0;
        const { registered_by, ...rest } = r;
        return { ...rest, matchCount, portalStatus: orgs.portalStatus(r, matchCount), registeredBy: registered_by ? nameOf.get(registered_by) || null : null };
      })
      .filter((r) => !wanted || r.portalStatus === wanted);
    return res.json({ reports: out });
  } catch (e) {
    return fail(res, e, "ORG_REPORTS_FAILED");
  }
});

module.exports = router;
