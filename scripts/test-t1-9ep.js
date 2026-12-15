// scripts/test-t1-9ep.js
// T1.9EP (tester 14.12): a junk photo in a test case. A case can now be reported from the match
// screen too, «Reklame, spam eller tullebilde» is a reason, and admin has «Nye saker» (last 7 days,
// with photo) in Sikkerhet → Saker to hide a case at once, or show it again.
//   node .\scripts\test-t1-9ep.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const cr = require("../server/lib/contentReports");
const now = Date.parse("2026-12-14T22:00:00Z");
ok(cr.RECENT_DAYS === 7, "seven days");
ok(cr.recentSince(now) === "2026-12-07T22:00:00.000Z", "since seven days back");
const rows = [
  { id: "a", type: "LOST", title: "Ribbetallerken", created_at: "2026-12-14T09:35:00Z", hidden_at: null },
  { id: "b", type: "FOUND", title: "Blå lue", created_at: "2026-12-14T10:00:00Z", hidden_at: "2026-12-14T11:00:00Z" },
  { id: null, created_at: "2026-12-14T12:00:00Z" },
];
const items = cr.shapeRecent(rows, new Map([["a", "https://x/a.jpg"]]));
ok(items.length === 2 && items[0].reportId === "b" && items[1].reportId === "a", "newest first, rows without id dropped");
ok(items[1].photoUrl === "https://x/a.jpg" && items[0].photoUrl === null, "photo url per case");
ok(items[1].createdAt === "2026-12-14T09:35:00Z" && !("created_at" in items[1].report), "created time moved out of the report");
ok(items[0].report.hidden_at && items[0].report.type === "FOUND", "hidden cases are listed too");

(async () => {
  const calls = [];
  const q = {
    select(f) { calls.push(["select", f]); return q; },
    is(c, v) { calls.push(["is", c, v]); return q; },
    gte(c, v) { calls.push(["gte", c, v]); return q; },
    order(c, o) { calls.push(["order", c, o]); return q; },
    limit(x) { calls.push(["limit", x]); return Promise.resolve({ data: rows.slice(0, 2), error: null }); },
  };
  const supa = { from(t) { calls.push(["from", t]); return q; } };
  const got = await cr.listRecent(supa, { now, thumbnails: async (_s, ids) => new Map(ids.map((id) => [id, `u:${id}`])) });
  ok(calls.some((c) => c[0] === "from" && c[1] === "reports") && calls.some((c) => c[0] === "is" && c[1] === "deleted_at" && c[2] === null), "reports not deleted");
  ok(calls.some((c) => c[0] === "gte" && c[1] === "created_at" && c[2] === "2026-12-07T22:00:00.000Z"), "created in the last seven days");
  ok(got.length === 2 && got[0].photoUrl === "u:b", "thumbnails joined");

  const route = read("server/routes/safety.js");
  ok(/router\.get\("\/admin\/content\/recent", requireUser, requireAdmin,/.test(route) && /contentReports\.listRecent\(supaAdmin\)/.test(route), "admin-only route");
  ok(route.indexOf('"/admin/content/recent"') < route.indexOf('"/admin/content/:reportId/restore"'), "declared before the id routes");

  const match = read("app/matches/[matchId].tsx");
  ok(/<ContentReportButton reportId=\{String\(other\.id\)\} \/>/.test(match), "report the other side's case from the match");
  const admin = read("app/safety-reports.tsx");
  ok(/casesView === "recent" && <RecentCasesList/.test(admin) && /casesView === "reported" && <ReportedCasesList/.test(admin), "two views under Saker");
  const list = read("src/ui/admin/RecentCasesList.tsx");
  ok(/fetchRecentCases\(\)/.test(list) && /hideCase\(pending\.item\.reportId\)/.test(list) && /restoreCase\(pending\.item\.reportId\)/.test(list), "hide and show again");
  ok(/<ConfirmSheet/.test(list) && /destructive=\{pending\?\.kind === "hide"\}/.test(list), "hiding asks first");

  const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
  for (const k of ["admin.cases.reported", "admin.cases.recent", "admin.recent.intro", "admin.recent.empty", "admin.recent.noPhoto", "admin.recent.openPhoto"])
    ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `${k} in both languages`);
  ok(no.includes('"contentReport.reason.SPAM": "Reklame, spam eller tullebilde"'), "junk photo reason (no)");
  ok(/"contentReport\.intro": "[^"]*ikke viser en gjenstand/.test(no) && /"contentReport\.intro": "[^"]*doesn't show an item/.test(en), "intro names junk photos");

  console.log(`T1_9EP_OK: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
