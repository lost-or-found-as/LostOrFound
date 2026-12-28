// scripts/test-t1-9gm.js
// T1.9GM: the admin can release or keep held photos; the morning report no longer lists held
// photos as waiting for the admin.
//   node .\scripts\test-t1-9gm.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const hp = require("../server/lib/heldPhotos");
ok(hp.decisionFor("release") === "RELEASED" && hp.decisionFor("KEEP") === "KEPT", "actions");
ok(hp.decisionFor("delete") === null && hp.decisionFor("") === null, "unknown action");
const now = Date.parse("2026-12-28T20:00:00Z");
const rel = hp.decisionUpdate("RELEASED", "a1", now);
ok(rel.moderation_status === "OK" && rel.admin_decision === "RELEASED" && rel.admin_reviewed_by === "a1" && rel.admin_reviewed_at === "2026-12-28T20:00:00.000Z", "release shows the photo");
const keep = hp.decisionUpdate("KEPT", "a1", now);
ok(!("moderation_status" in keep) && keep.admin_decision === "KEPT", "keep leaves it hidden");

const rows = [
  { id: 7, report_id: "r1", path: "report-images/reports/r1/a.jpg", created_by: "u1", moderation_reason: "PERSON", moderation_checked_at: "2026-12-27T10:00:00Z",
    reports: { id: "r1", type: "LOST", title: "Lommebok", category: "WALLET", subcategory_key: null, subcategory_custom: null, deleted_at: null } },
  { id: 8, report_id: "r2", path: "x", created_by: "u2", moderation_reason: null, created_at: "2026-12-26T10:00:00Z",
    reports: { id: "r2", type: "FOUND", deleted_at: "2026-12-27T00:00:00Z" } },
];
const shaped = hp.shapeHeld(rows, new Map([["7", "https://signed"]]));
ok(shaped.length === 1, "deleted cases left out");
ok(shaped[0].id === "7" && shaped[0].reason === "PERSON" && shaped[0].photoUrl === "https://signed" && shaped[0].report.type === "LOST", "row shape");
ok(!JSON.stringify(shaped).includes("u1"), "no owner id");

// decideHeld: only a photo still held and not reviewed is changed.
const fakeSupa = (result) => {
  const calls = [];
  const q = { update: (v) => (calls.push(["update", v]), q), eq: (...a) => (calls.push(["eq", ...a]), q), is: (...a) => (calls.push(["is", ...a]), q),
    select: () => q, maybeSingle: async () => result };
  return { from: () => q, calls };
};
(async () => {
  const s1 = fakeSupa({ data: { id: 7, report_id: "r1", created_by: "u1" }, error: null });
  const out = await hp.decideHeld(s1, "7", "release", "a1", now);
  ok(out.decision === "RELEASED" && out.row.created_by === "u1", "release returns the row");
  ok(s1.calls.some((c) => c[0] === "eq" && c[1] === "moderation_status" && c[2] === "HELD") && s1.calls.some((c) => c[0] === "is" && c[1] === "admin_reviewed_at"), "guarded update");
  ok((await hp.decideHeld(fakeSupa({ data: null, error: null }), "7", "keep", "a1")).error === "HELD_PHOTO_NOT_FOUND", "already reviewed");
  ok((await hp.decideHeld(fakeSupa({ data: null, error: null }), "7", "nope", "a1")).error === "HELD_PHOTO_BAD_ACTION", "bad action");

  // Routes, notice and push policy.
  const safety = read("server/routes/safety.js");
  ok(safety.includes('router.get("/admin/held-photos", requireUser, requireAdmin,'), "list route is admin only");
  ok(safety.includes('router.post("/admin/held-photos/:id/decide", requireUser, requireAdmin,'), "decide route is admin only");
  ok(safety.includes("notifyImageReleased(out.row)"), "owner told on release");
  ok(read("server/lib/adminAlert.js").includes('type: "IMAGE_RELEASED"'), "notice type");
  ok(require("../server/lib/pushPolicy.js") && read("server/lib/pushPolicy.js").includes('IMAGE_RELEASED: ["account", "ALWAYS"]'), "push policy");
  for (const lang of ["no", "en", "sv", "de"]) {
    const loc = JSON.parse(read(`server/locales/${lang}.json`));
    ok(loc["push.imageReleased.title"] && loc["push.imageReleased.body"], `${lang}: release notice`);
  }

  // Migration.
  const mig = read("supabase/migrations/20261228200000_t1_9gm_held_photo_review.sql");
  ok(/add column if not exists admin_decision text/.test(mig) && /add column if not exists admin_reviewed_at timestamptz/.test(mig), "columns");
  ok(/if not exists \(select 1 from pg_constraint/.test(mig) && /create index if not exists report_images_held_unreviewed/.test(mig), "repeatable");

  // Morning report: held photos are a count of the last day, not something waiting.
  const dr = require("../server/lib/dailyReport");
  const no = JSON.parse(read("server/locales/no.json"));
  const zero = { newAccounts: 0, newLost: 0, newFound: 0, activeLost: 0, activeFound: 0, newMatches: 0, solved: 0, pushes: 0,
    openContent: 0, openChats: 0, heldPhotos: 13, newFeedback: 0, openFeedback: 0, analyses: 0, analysesFailed: 0, costUsd: 0 };
  const r = dr.renderDailyReport(zero, Date.parse("2026-12-28T06:01:00Z"));
  ok(r.text.startsWith(no["email.dailyReport.allClear"]), "held photos alone do not wait for the admin");
  ok(r.text.includes("Bilder holdt tilbake: 13 (vises bare for eieren)"), "held photos counted");
  ok(read("server/lib/dailyReport.js").includes('.eq("moderation_status", "HELD").gte("moderation_checked_at", since)'), "only the last day");

  console.log(`T1.9GM OK (${n} checks)`);
})().catch((e) => { console.error(e); process.exit(1); });
