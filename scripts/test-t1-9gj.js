// scripts/test-t1-9gj.js
// T1.9GJ: claims against fishing for valuables (server). Off unless CLAIM_CHECK_ENABLED or the owner
// is in CLAIM_CHECK_TEST_USER_IDS, so 1.0.0 builds keep confirming directly.
//   node .\scripts\test-t1-9gj.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

const c = require(path.join(root, "server/lib/matchClaims.js"));
eq(c.claimCheckEnabled("u1", {}), false, "off by default");
eq(c.claimCheckEnabled("u1", { CLAIM_CHECK_ENABLED: "true" }), true, "on for everyone");
eq(c.claimCheckEnabled("u1", { CLAIM_CHECK_TEST_USER_IDS: "u0, u1" }), true, "on for a test owner");
eq(c.claimCheckEnabled("u2", { CLAIM_CHECK_TEST_USER_IDS: "u0,u1" }), false, "not for others");
eq(c.claimNeededFor({ category: "JEWELRY" }), true, "jewelry needs a claim");
eq(c.claimNeededFor({ category: "PERSONAL" }), true, "wallets etc. need a claim");
eq(c.claimNeededFor({ category: "PETS" }), false, "pets do not (time matters)");
eq(c.normalizeDetail("  ab ").error, "CLAIM_DETAIL_TOO_SHORT", "too short");
eq(c.normalizeDetail("x".repeat(501)).error, "CLAIM_DETAIL_TOO_LONG", "too long");
eq(c.normalizeDetail("Gravering  inni:\n K + M").value, "Gravering inni: K + M", "spaces tidied");
eq([c.decisionStatus("approve"), c.decisionStatus("REJECT"), c.decisionStatus("flag"), c.decisionStatus("x")], ["APPROVED", "REJECTED", "FLAGGED", null], "decisions");
const row = { id: "c1", owner_id: "o", finder_id: "f", detail: "Gravering K + M", status: "PENDING", created_at: "2026-12-28T10:00:00Z" };
eq(c.claimView(row, "o").mine, true, "owner sees own claim");
eq(c.claimView(row, "f").detail, "Gravering K + M", "finder reads the description");
eq(c.claimView(row, "x"), null, "nobody else");
const now = Date.parse("2026-12-28T12:00:00Z");
const d = (days) => new Date(now - days * 86400000).toISOString();
eq(c.distinctClaimedItems([{ found_id: "a", created_at: d(1) }, { found_id: "a", created_at: d(2) }, { found_id: "b", created_at: d(3) }, { found_id: "c", created_at: d(40) }], now), 2, "distinct items within 30 days");
eq([c.FISHING_THRESHOLD, c.FISHING_WINDOW_DAYS], [3, 30], "3 claims in 30 days alert admins");

const sql = read("supabase/migrations/20261228110000_t1_9gj_match_claims.sql");
ok(sql.includes("create table if not exists public.match_claims"), "table");
ok(sql.includes("check (status in ('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED'))"), "statuses");
ok(sql.includes("where status = 'PENDING'"), "one open claim per match");
ok(sql.includes("enable row level security") && sql.includes("revoke all on public.match_claims from anon, authenticated"), "server only");
ok(sql.includes("references auth.users(id) on delete cascade"), "removed with the account");

const r = read("server/routes/matches.js");
ok(r.includes('router.post("/:id/claim", requireUser'), "claim route");
ok(r.includes('router.post("/:id/claim/decide", requireUser'), "decide route");
ok(r.includes('return res.status(409).json({ error: "CLAIM_REQUIRED"'), "confirm refused without an approved claim");
ok(/claims\.claimCheckEnabled\(user\.id\) && claims\.claimNeededFor\(match\.found\)/.test(r), "only when on and not a pet");
ok(r.includes('if (match.found?.user_id !== user.id) return res.status(403).json({ error: "Only FOUND owner can decide" });'), "only the finder decides");
ok(r.includes('confirmMatch(match, { notifyUserId: match.lost?.user_id, notifyKey: "push.matchClaimApproved" })'), "approve confirms and tells the owner");
ok(r.includes('confirmMatch(match, { notifyUserId: match.found?.user_id, notifyKey: "push.matchConfirmed" })'), "owner confirmation unchanged");
ok(r.includes('notifyAdminsClaim({ type: "CLAIM_FLAGGED"') && r.includes('notifyAdminsClaim({ type: "CLAIM_PATTERN"'), "admins told");
ok(r.includes("claim_required: claimRequired,"), "the app is told a claim is needed");
ok(read("server/lib/adminAlert.js").includes("async function notifyAdminsClaim"), "admin push helper");

for (const lang of ["no", "en", "sv", "de"]) {
  const j = JSON.parse(read(`server/locales/${lang}.json`));
  for (const k of ["push.matchClaim", "push.matchClaimApproved", "push.matchClaimRejected", "push.claimPattern", "push.claimFlagged"]) {
    ok(!!j[`${k}.title`] && !!j[`${k}.body`], `${lang}: ${k}`);
  }
  ok(j["push.claimPattern.body"].includes("{{count}}"), `${lang}: count in pattern text`);
}
console.log(`T1.9GJ OK (${n} checks)`);
