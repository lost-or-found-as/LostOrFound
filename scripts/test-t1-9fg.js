// scripts/test-t1-9fg.js
// T1.9FG: organizations for the business portal, first part: tables (server only), membership
// checks, invitations stored as a hash and tied to the invited e-mail, the portal status of a
// found case, and /org hidden unless ORG_PORTAL_ENABLED=true.
//   node .\scripts\test-t1-9fg.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const Module = require("module");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// The library without a real Supabase client.
const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (/supabaseClient$/.test(request)) return { supaAdmin: {} };
  return realLoad.apply(this, arguments);
};
const orgs = require(path.join(root, "server/lib/orgs.js"));

ok(orgs.accountEmail("12345678-90ab-cdef-1234-567890abcdef", "admin@lostorfound.app") === "admin+org-1234567890ab@lostorfound.app", "account mail by plus addressing");
ok(orgs.hashToken("abc").length === 64 && orgs.hashToken("abc") !== "abc", "token hashed");

const now = Date.parse("2026-12-20T12:00:00Z");
ok(orgs.portalStatus({ status: "CLOSED" }, 2, now) === "HANDED_OVER", "closed = handed over");
ok(orgs.portalStatus({ status: "ACTIVE", visible_until: "2026-12-25T00:00:00Z" }, 1, now) === "EXPIRING", "ends within 7 days");
ok(orgs.portalStatus({ status: "ACTIVE", visible_until: "2027-03-01T00:00:00Z" }, 1, now) === "MATCH", "match");
ok(orgs.portalStatus({ status: "ACTIVE", visible_until: "2027-03-01T00:00:00Z" }, 0, now) === "NEW", "new");

// A fake client for the membership check and invitations.
function fakeSupa(tables) {
  return {
    from(name) {
      const rows = tables[name] || [];
      const q = { filters: [], _single: false };
      const api = {
        select() { return api; },
        eq(col, val) { q.filters.push((r) => r[col] === val); return api; },
        is(col, val) { q.filters.push((r) => r[col] === val); return api; },
        maybeSingle() { const r = rows.filter((x) => q.filters.every((f) => f(x))); return Promise.resolve({ data: r[0] || null, error: null }); },
        upsert(row) { (tables[name] = tables[name] || []).push(row); return Promise.resolve({ error: null }); },
        update(patch) { return { eq(col, val) { return { is() { rows.filter((r) => r[col] === val).forEach((r) => Object.assign(r, patch)); return Promise.resolve({ error: null }); } }; } }; },
      };
      return api;
    },
  };
}

(async () => {
  const orgId = "11111111-1111-1111-1111-111111111111";
  const supa = fakeSupa({
    organization_members: [
      { id: "m1", organization_id: orgId, user_id: "u-admin", role: "ADMIN", organizations: { id: orgId, name: "Hotel", status: "ACTIVE", account_user_id: "acct" } },
      { id: "m2", organization_id: orgId, user_id: "u-staff", role: "STAFF", organizations: { id: orgId, name: "Hotel", status: "ACTIVE", account_user_id: "acct" } },
    ],
  });
  const a = await orgs.loadMembership(supa, orgId, "u-admin", { role: "ADMIN" });
  ok(a.org.account_user_id === "acct" && a.member.role === "ADMIN", "admin passes");
  await assert.rejects(orgs.loadMembership(supa, orgId, "u-staff", { role: "ADMIN" }), (e) => e.code === "ORG_ADMIN_REQUIRED"); n++;
  await assert.rejects(orgs.loadMembership(supa, orgId, "u-other"), (e) => e.code === "ORG_NOT_FOUND" && e.status === 404); n++;
  await assert.rejects(orgs.loadMembership(supa, "not-a-uuid", "u-admin"), (e) => e.code === "ORG_NOT_FOUND"); n++;

  const token = "x".repeat(32);
  const inv = fakeSupa({ organization_invites: [{ id: "i1", organization_id: orgId, email: "ida@hotel.no", role: "STAFF", expires_at: "2027-01-01T00:00:00Z", accepted_at: null, token_hash: orgs.hashToken(token) }] });
  // maybeSingle in the fake filters on token_hash through eq
  await assert.rejects(orgs.acceptInvite(inv, { token, userId: "u9", userEmail: "someone@else.no", now }), (e) => e.code === "INVITE_EMAIL_MISMATCH"); n++;
  const done = await orgs.acceptInvite(inv, { token, userId: "u9", userEmail: "IDA@hotel.no", now });
  ok(done.organizationId === orgId && done.role === "STAFF", "invite accepted by the invited e-mail");
  await assert.rejects(orgs.acceptInvite(inv, { token, userId: "u9", userEmail: "ida@hotel.no", now }), (e) => e.code === "INVITE_USED"); n++;

  // Static checks
  const sql = read("supabase/migrations/20261220130000_t1_9fg_organizations.sql");
  ok(/enable row level security/.test(sql) && /revoke all on public\.organizations, public\.organization_members, public\.organization_invites from anon, authenticated/.test(sql), "server only");
  ok(/token_hash text not null unique/.test(sql) && !/\btoken text\b/.test(sql), "only the hash is stored");
  ok(/add column if not exists registered_by/.test(sql), "who registered");
  const routes = read("server/routes/org.js");
  ok(/ORG_PORTAL_ENABLED/.test(routes) && /router\.use\(\(req, res, next\) => \(enabled\(\) \? next\(\) : res\.status\(404\)/.test(routes), "hidden behind the flag");
  ok(/router\.post\("\/", requireUser, requireAdmin/.test(routes), "only Lost or Found admins create organizations");
  ok(/requireOrgMember\(\{ role: "ADMIN" \}\)/.test(routes), "only organization admins invite");
  ok(/\.eq\("user_id", req\.org\.account_user_id\)/.test(routes), "cases are the organization's own");
  ok(/app\.use\("\/org",orgRoutes\)/.test(read("server/index.js")), "mounted");
  console.log(`OK: T1.9FG ${n} checks`);
})().catch((e) => { console.error(e); process.exit(1); });
