"use strict";
// T1.9FG: organizations for the business portal. An organization owns its cases through its own
// account user, so matching, chat and handover work as for any user; staff act through /org and
// every call checks membership here. The account's mail goes to admin@ by plus addressing.
const crypto = require("crypto");

const ROLES = Object.freeze(["ADMIN", "STAFF"]);
const KINDS = Object.freeze(["HOTEL", "SCHOOL", "SHOPPING_CENTRE", "TRANSPORT", "VENUE", "OTHER"]);
const INVITE_DAYS = 14;
const EXPIRING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function orgError(code, status) {
  return Object.assign(new Error(code), { code, status });
}

const cleanName = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
const cleanEmail = (v) => String(v ?? "").trim().toLowerCase();
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

/** The account address of an organization: plus addressing to the admin mailbox. */
function accountEmail(id, base = process.env.ORG_ACCOUNT_EMAIL_BASE || "admin@lostorfound.app") {
  const [local, domain] = String(base).split("@");
  return `${local}+org-${String(id).replace(/-/g, "").slice(0, 12)}@${domain}`;
}

/** Memberships of a user: [{ organizationId, role, name, kind, status }]. */
async function membershipsFor(supa, userId) {
  const { data, error } = await supa
    .from("organization_members")
    .select("organization_id, role, display_name, organizations(id, name, kind, status, address, lat, lng)")
    .eq("user_id", userId);
  if (error) throw error;
  return (data || [])
    .filter((m) => m.organizations)
    .map((m) => ({
      organizationId: m.organization_id,
      role: m.role,
      displayName: m.display_name || null,
      name: m.organizations.name,
      kind: m.organizations.kind,
      status: m.organizations.status,
      address: m.organizations.address || null,
      hasPlace: Number.isFinite(m.organizations.lat) && Number.isFinite(m.organizations.lng),
      // Members need the point to place the items they register (T1.9FI).
      lat: Number.isFinite(m.organizations.lat) ? m.organizations.lat : null,
      lng: Number.isFinite(m.organizations.lng) ? m.organizations.lng : null,
    }));
}

/** The member row and organization, or an error: 404 for non-members, 403 for a missing role. */
async function loadMembership(supa, orgId, userId, { role } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(String(orgId || ""))) throw orgError("ORG_NOT_FOUND", 404);
  const { data, error } = await supa
    .from("organization_members")
    .select("id, role, display_name, organizations(id, name, kind, status, account_user_id, address, lat, lng)")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.organizations) throw orgError("ORG_NOT_FOUND", 404);
  if (data.organizations.status !== "ACTIVE") throw orgError("ORG_PAUSED", 403);
  if (role === "ADMIN" && data.role !== "ADMIN") throw orgError("ORG_ADMIN_REQUIRED", 403);
  return { member: { id: data.id, role: data.role, displayName: data.display_name }, org: data.organizations };
}

/** Express middleware: req.org and req.orgMember, or the error. */
function requireOrgMember(opts = {}) {
  return async (req, res, next) => {
    try {
      const { supaAdmin } = require("../supabaseClient");
      const { member, org } = await loadMembership(supaAdmin, req.params.orgId, req.user.id, opts);
      req.org = org;
      req.orgMember = member;
      return next();
    } catch (e) {
      return res.status(e.status || 500).json({ error: e.code || "ORG_CHECK_FAILED" });
    }
  };
}

/**
 * Creates an organization (Lost or Found admin only): its account user, its profile name and
 * the first admin member.
 */
async function createOrganization(supa, { name, kind, adminUserId, createdBy }) {
  const orgName = cleanName(name);
  if (orgName.length < 2) throw orgError("ORG_NAME_REQUIRED", 400);
  const orgKind = KINDS.includes(String(kind || "").toUpperCase()) ? String(kind).toUpperCase() : "OTHER";
  const id = crypto.randomUUID();
  const { data: created, error: userError } = await supa.auth.admin.createUser({
    email: accountEmail(id),
    email_confirm: true,
    user_metadata: { organization_account: true, organization_id: id },
  });
  if (userError || !created?.user?.id) throw userError || orgError("ORG_ACCOUNT_FAILED", 500);
  const accountUserId = created.user.id;
  const { error: orgError2 } = await supa
    .from("organizations")
    .insert({ id, name: orgName, kind: orgKind, account_user_id: accountUserId, created_by: createdBy || null });
  if (orgError2) throw orgError2;
  const { error: profileError } = await supa.from("profiles").upsert({ id: accountUserId, display_name: orgName });
  if (profileError) throw profileError;
  if (adminUserId) {
    const { error: memberError } = await supa
      .from("organization_members")
      .insert({ organization_id: id, user_id: adminUserId, role: "ADMIN" });
    if (memberError) throw memberError;
  }
  return { id, name: orgName, kind: orgKind, accountUserId };
}

/** An invitation: the plain token goes back once (to put in the link); only its hash is stored. */
async function createInvite(supa, { orgId, email, role, createdBy, now = Date.now() }) {
  const address = cleanEmail(email);
  if (!validEmail(address)) throw orgError("INVITE_EMAIL_INVALID", 400);
  const inviteRole = ROLES.includes(String(role || "").toUpperCase()) ? String(role).toUpperCase() : "STAFF";
  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(now + INVITE_DAYS * DAY_MS).toISOString();
  const { data, error } = await supa
    .from("organization_invites")
    .insert({ organization_id: orgId, email: address, role: inviteRole, token_hash: hashToken(token), expires_at: expiresAt, created_by: createdBy || null })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, token, email: address, role: inviteRole, expiresAt };
}

/** Accepts an invitation for the signed-in user; the e-mail must be the one invited. */
async function acceptInvite(supa, { token, userId, userEmail, now = Date.now() }) {
  if (!token || String(token).length < 20) throw orgError("INVITE_NOT_FOUND", 404);
  const { data: invite, error } = await supa
    .from("organization_invites")
    .select("id, organization_id, email, role, expires_at, accepted_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (error) throw error;
  if (!invite) throw orgError("INVITE_NOT_FOUND", 404);
  if (invite.accepted_at) throw orgError("INVITE_USED", 409);
  if (Date.parse(invite.expires_at) <= now) throw orgError("INVITE_EXPIRED", 410);
  if (cleanEmail(userEmail) !== invite.email) throw orgError("INVITE_EMAIL_MISMATCH", 403);
  const { error: memberError } = await supa
    .from("organization_members")
    .upsert({ organization_id: invite.organization_id, user_id: userId, role: invite.role }, { onConflict: "organization_id,user_id" });
  if (memberError) throw memberError;
  const { error: markError } = await supa
    .from("organization_invites")
    .update({ accepted_at: new Date(now).toISOString(), accepted_by: userId })
    .eq("id", invite.id)
    .is("accepted_at", null);
  if (markError) throw markError;
  return { organizationId: invite.organization_id, role: invite.role };
}

/** The portal's status of a found case: HANDED_OVER, EXPIRING, MATCH or NEW. */
function portalStatus(report, matchCount, now = Date.now()) {
  const status = String(report?.status || "").toUpperCase();
  if (status === "CLOSED" || report?.closed_at) return "HANDED_OVER";
  const until = Date.parse(report?.visible_until || "");
  if (Number.isFinite(until) && until - now <= EXPIRING_DAYS * DAY_MS) return "EXPIRING";
  if (matchCount > 0) return "MATCH";
  return "NEW";
}

module.exports = {
  ROLES,
  KINDS,
  INVITE_DAYS,
  EXPIRING_DAYS,
  accountEmail,
  hashToken,
  membershipsFor,
  loadMembership,
  requireOrgMember,
  createOrganization,
  createInvite,
  acceptInvite,
  portalStatus,
};
