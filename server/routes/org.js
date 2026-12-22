"use strict";
// T1.9FG: the business portal's server routes, first part (hidden behind ORG_PORTAL_ENABLED).
//   GET  /org/me                       the signed-in user's organizations
//   POST /org                          create an organization (Lost or Found admin only)
//   GET  /org/:orgId/members           members (any member)
//   POST /org/:orgId/invites           invite a colleague by e-mail (organization admin)
//   POST /org/invites/accept           accept an invitation (signed-in user with that e-mail)
//   GET  /org/:orgId/reports           the organization's found cases with portal status
// T1.9FI:
//   GET  /org/catalog                  categories, items and colours (names in Norwegian and English)
//   PATCH /org/:orgId                  where the organization keeps lost property (organization admin)
//   *    /org/:orgId/as/...            a member registers and edits found items for the organization:
//                                      the request goes to the app's own routes as the organization's
//                                      account, so matching, photo and text checks work as in the app
const express = require("express");
const { supaAdmin } = require("../supabaseClient");
const { requireUser } = require("../mw/auth");
const { requireAdmin, adminAccess } = require("../mw/admin");
const orgs = require("../lib/orgs");
const inbox = require("../lib/orgInbox");
const { splitImagePath, loadThumbnailUrls } = require("../lib/reportThumbnails");
const catalog = require("../data/itemCatalog.json");
// The app's own routes, loaded when first used (they are mounted on their own paths too).
const lazy = (file) => (req, res, next) => require(file)(req, res, next);

const router = express.Router();

const enabled = () => String(process.env.ORG_PORTAL_ENABLED || "").toLowerCase() === "true";
// The portal's address, e.g. https://<api host>/portal while it is hidden.
const portalUrl = () => String(process.env.ORG_PORTAL_URL || "https://api.lostorfound.app/portal").replace(/\/+$/, "");

// Hidden: without the flag the routes do not exist.
router.use((req, res, next) => (enabled() ? next() : res.status(404).json({ error: "NOT_FOUND" })));

// T1.9FI: a readable name for members: their name in the organization, else their profile name
// (not the default «Bruker»), else their e-mail address. Only shown inside the organization.
const DEFAULT_PROFILE_NAMES = new Set(["bruker", "user"]);
async function memberNames(orgId, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  const names = new Map();
  if (!ids.length) return names;
  const [{ data: members }, { data: profiles }] = await Promise.all([
    supaAdmin.from("organization_members").select("user_id, display_name").eq("organization_id", orgId).in("user_id", ids),
    supaAdmin.from("profiles").select("id, display_name").in("id", ids),
  ]);
  for (const p of profiles || []) {
    const name = String(p.display_name || "").trim();
    if (name && !DEFAULT_PROFILE_NAMES.has(name.toLowerCase())) names.set(p.id, name);
  }
  for (const m of members || []) if (m.display_name) names.set(m.user_id, m.display_name);
  for (const id of ids) {
    if (names.has(id)) continue;
    const { data } = await supaAdmin.auth.admin.getUserById(id).catch(() => ({ data: null }));
    if (data?.user?.email) names.set(id, data.user.email);
  }
  return names;
}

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

router.get("/catalog", requireUser, (_req, res) => {
  const pick = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, { no: v.no, en: v.en }]));
  return res.json({ categories: pick(catalog.categories), items: pick(catalog.items), itemCategories: catalog.itemCategories, colors: pick(catalog.colors) });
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
    const names = await memberNames(req.org.id, (data || []).map((m) => m.user_id));
    return res.json({
      members: (data || []).map((m) => ({ id: m.id, role: m.role, name: names.get(m.user_id) || null, you: m.user_id === req.user.id })),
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
    const nameOf = await memberNames(req.org.id, reports.map((r) => r.registered_by));
    // T1.9FP: the first photo of each item, as in the approved sketch (the organization's own photos).
    const thumbs = await loadThumbnailUrls(supaAdmin, ids);
    const wanted = String(req.query.status || "").toUpperCase();
    const out = reports
      .map((r) => {
        const matchCount = counts.get(r.id) || 0;
        const { registered_by, ...rest } = r;
        return { ...rest, matchCount, portalStatus: orgs.portalStatus(r, matchCount), registeredBy: registered_by ? nameOf.get(registered_by) || null : null, thumbnailUrl: thumbs.get(r.id) || null };
      })
      .filter((r) => !wanted || r.portalStatus === wanted);
    return res.json({ reports: out });
  } catch (e) {
    return fail(res, e, "ORG_REPORTS_FAILED");
  }
});

// T1.9FN: one found item in the portal: photos, details, who registered it and its matches.
// The lost case behind a match is not shown; members see whether the owner has confirmed it.
const DETAIL_FIELDS = "id, title, category, subcategory_key, color, brand, description, location_label, occurred_at, created_at, status, visible_until, closed_at, custody, custody_place, registered_by";
router.get("/:orgId/reports/:reportId", requireUser, orgs.requireOrgMember(), async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.reportId)) return res.status(404).json({ error: "REPORT_NOT_FOUND" });
    const r = await supaAdmin
      .from("reports")
      .select(DETAIL_FIELDS)
      .eq("id", req.params.reportId)
      .eq("user_id", req.org.account_user_id)
      .eq("type", "FOUND")
      .is("deleted_at", null)
      .maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return res.status(404).json({ error: "REPORT_NOT_FOUND" });
    const [imgs, ms] = await Promise.all([
      supaAdmin.from("report_images").select("path, sort_order, moderation_status").eq("report_id", r.data.id).order("sort_order", { ascending: true }),
      supaAdmin.from("matches").select("id, status, created_at").eq("found_id", r.data.id).neq("status", "DISMISSED").order("created_at", { ascending: false }),
    ]);
    if (imgs.error) throw imgs.error;
    if (ms.error) throw ms.error;
    const images = [];
    for (const row of imgs.data || []) {
      const split = splitImagePath(row.path);
      if (!split) continue;
      const { data } = await supaAdmin.storage.from(split.bucket).createSignedUrl(split.objectPath, 3600);
      images.push({ path: row.path, url: data?.signedUrl || null, held: String(row.moderation_status || "").toUpperCase() === "HELD" });
    }
    const matches = ms.data || [];
    const chatIds = matches.filter((m) => inbox.CHAT_MATCH_STATUSES.includes(m.status)).map((m) => m.id);
    const counts = new Map();
    if (chatIds.length) {
      const c = await supaAdmin.from("messages").select("conversation_id").in("conversation_id", chatIds).limit(5000);
      if (c.error) throw c.error;
      for (const x of c.data || []) counts.set(x.conversation_id, (counts.get(x.conversation_id) || 0) + 1);
    }
    const { registered_by, ...report } = r.data;
    const nameOf = await memberNames(req.org.id, [registered_by]);
    return res.json({
      report,
      registeredBy: registered_by ? nameOf.get(registered_by) || null : null,
      portalStatus: orgs.portalStatus(report, matches.length),
      images,
      matches: matches.map((m) => ({ id: m.id, at: m.created_at, chat: inbox.CHAT_MATCH_STATUSES.includes(m.status), messages: counts.get(m.id) || 0 })),
    });
  } catch (e) {
    return fail(res, e, "ORG_REPORT_FAILED");
  }
});

router.patch("/:orgId", requireUser, orgs.requireOrgMember({ role: "ADMIN" }), async (req, res) => {
  try {
    const address = String(req.body?.address ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!address || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ error: "ORG_PLACE_INVALID" });
    }
    const { error } = await supaAdmin
      .from("organizations")
      .update({ address, lat, lng, updated_at: new Date().toISOString() })
      .eq("id", req.org.id);
    if (error) throw error;
    return res.json({ ok: true, address });
  } catch (e) {
    return fail(res, e, "ORG_UPDATE_FAILED");
  }
});

// T1.9FK: the shared inbox. Answers go through /as/matches/:id/messages below, so they follow
// the app's own rules (blocks, limits, push to the owner).
router.get("/:orgId/inbox", requireUser, orgs.requireOrgMember(), async (req, res) => {
  try {
    return res.json(await inbox.listInbox(req.org));
  } catch (e) {
    return fail(res, e, "ORG_INBOX_FAILED");
  }
});

router.get("/:orgId/inbox/:matchId", requireUser, orgs.requireOrgMember(), async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.matchId)) return res.status(404).json({ error: "CONVERSATION_NOT_FOUND" });
    const thread = await inbox.loadThread(req.org, req.params.matchId, req.user.id, (ids) => memberNames(req.org.id, ids));
    if (!thread) return res.status(404).json({ error: "CONVERSATION_NOT_FOUND" });
    return res.json({ ...thread, orgName: req.org.name, address: req.org.address || null });
  } catch (e) {
    return fail(res, e, "ORG_INBOX_FAILED");
  }
});

// T1.9FI: what a member may do as the organization. Anything not listed answers 404.
const UUID = "[0-9a-f-]{36}";
const ACT_ALLOWED = [
  ["POST", new RegExp(`^/reports$`)],
  ["GET", new RegExp(`^/reports/${UUID}$`)],
  ["PATCH", new RegExp(`^/reports/${UUID}$`)],
  ["POST", new RegExp(`^/reports/${UUID}/close$`)],
  ["POST", new RegExp(`^/reports/${UUID}/images$`)],
  ["POST", new RegExp(`^/reports/${UUID}/images/remove$`)],
  ["POST", new RegExp(`^/storage/signed-upload$`)],
  ["GET", new RegExp(`^/storage/signed-download$`)],
  ["POST", new RegExp(`^/storage/signed-download-batch$`)],
  ["POST", new RegExp(`^/image-analysis$`)],
  ["GET", new RegExp(`^/geo/search$`)],
  // T1.9FK: answer the owner, check ownership and hand the item over.
  ["POST", new RegExp(`^/matches/${UUID}/messages$`)],
  ["GET", new RegExp(`^/trust/MATCH/${UUID}$`)],
  ["POST", new RegExp(`^/trust/MATCH/${UUID}/question$`)],
  ["POST", new RegExp(`^/trust/question/${UUID}/judge$`)],
  ["POST", new RegExp(`^/trust/MATCH/${UUID}/handover$`)],
  ["POST", new RegExp(`^/resolutions/propose$`)],
];
const actAllowed = (method, p) => ACT_ALLOWED.some(([m, re]) => m === method && re.test(p));

const actRouter = express.Router();
actRouter.use("/reports", lazy("./reports"));
actRouter.use("/reports", lazy("./reportImages"));
actRouter.use("/storage", lazy("./storage"));
actRouter.use("/image-analysis", lazy("./imageAnalysis"));
actRouter.use("/geo", lazy("./geo"));
actRouter.use("/matches", lazy("./matches"));
actRouter.use("/trust", lazy("./trust"));
actRouter.use("/resolutions", lazy("./resolutions"));

router.use(
  "/:orgId/as",
  requireUser,
  orgs.requireOrgMember(),
  (req, res, next) => {
    if (!actAllowed(req.method, req.path)) return res.status(404).json({ error: "NOT_FOUND" });
    // From here on the app's routes see the organization's account. auth.js lets this request
    // through because req.orgActing is set; it cannot be set from outside the server.
    req.orgActing = { orgId: req.org.id, memberUserId: req.user.id, role: req.orgMember.role };
    req.user = { id: req.org.account_user_id, email: null, is_anonymous: false, app_metadata: { provider: "organization" }, user_metadata: {} };
    req.isGuest = false;
    // T1.9FK: remember which member wrote an answer the organization sent.
    if (req.method === "POST" && /^\/matches\/[0-9a-f-]{36}\/messages$/.test(req.path)) {
      const json = res.json.bind(res);
      const { orgId, memberUserId } = req.orgActing;
      res.json = (body) => {
        if (res.statusCode < 300 && body?.message?.id) void inbox.recordAuthor(orgId, body.message.id, memberUserId);
        return json(body);
      };
    }
    return next();
  },
  actRouter,
);

module.exports = router;
