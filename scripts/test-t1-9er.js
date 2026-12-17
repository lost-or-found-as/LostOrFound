// scripts/test-t1-9er.js
// T1.9ER: photos and text are checked before an area alert or «Synlig i nærheten» is bought (no
// photo waiting, none held), and while such a campaign is live the photos, title and category are
// locked. The text check also stops crude language and advertising.
//   node .\scripts\test-t1-9er.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const pr = require("../server/lib/publicReadiness");
const on = { IMAGE_ANALYSIS_ENABLED: "true", ANTHROPIC_API_KEY: "k" };
const rows = [
  { path: "b/r/1.jpg", moderation_status: "OK" },
  { path: "b/r/2.jpg", moderation_status: null },
  { path: "b/r/3.jpg", moderation_status: "HELD", moderation_reason: "DOCUMENT" },
  { path: "b/r/4.jpg", moderation_status: "held", moderation_reason: null },
];
const g = pr.photoGate(rows, { env: on });
ok(g.pending.length === 1 && g.pending[0] === "b/r/2.jpg", "unchecked photo waits while the check is on");
ok(g.held.length === 2 && g.held[0].reason === "DOCUMENT" && g.held[1].reason === "OTHER", "held photos with reason");
ok(pr.photoGate(rows, { env: {} }).pending.length === 0, "with the check off nothing waits");
const now = Date.parse("2026-12-16T12:00:00Z");
ok(pr.liveCampaignUntil([{ status: "ACTIVE", ends_at: "2026-12-20T00:00:00Z" }, { status: "ACTIVE", ends_at: "2026-12-23T00:00:00Z" }], now) === "2026-12-23T00:00:00Z", "lock until the latest live end");
ok(pr.liveCampaignUntil([{ status: "ACTIVE", ends_at: "2026-12-01T00:00:00Z" }, { status: "COMPLETED", ends_at: "2026-12-30T00:00:00Z" }], now) === null, "ended or finished campaigns do not lock");
ok(pr.lockedChanges({ title: "Katt", category: "PETS" }, { title: "Katt", category: "BAGS", description: "x" }).join() === "category", "only real changes to locked fields");
ok(pr.lockedChanges({ title: "Katt" }, { description: "ny" }).length === 0, "description stays editable");

const commerce = read("server/routes/reportCommerce.js");
ok(/router\.get\("\/reports\/:reportId\/public-check"/.test(commerce), "public-check route");
const gateAt = commerce.indexOf('error: "PHOTO_CHECK_PENDING"');
ok(gateAt > 0 && commerce.indexOf('error: "PHOTO_NOT_ALLOWED"') > gateAt && gateAt < commerce.indexOf("let priceSnapshot"), "orders refuse waiting and held photos before anything is bought");
const reports = read("server/routes/reports.js");
ok(/lockedChanges\(existing, patch\)/.test(reports) && /error: "CASE_LOCKED"/.test(reports), "edit refuses locked fields");
ok(/existing\.share_token \|\| campaignUntil/.test(reports), "description re-checked while live");
ok(/locked_until: liveCampaignUntil\(campaignsResult\.data\)/.test(reports), "case detail says until when");
const imgs = read("server/routes/reportImages.js");
ok((imgs.match(/error: "CASE_LOCKED"/g) || []).length === 2 && /moderation_status \|\| ""\)\.toUpperCase\(\) !== "HELD"/.test(imgs), "no new or removed photos while live, except a held one");

const cs = read("server/lib/contentSafety.js");
ok(/"OBSCENE", "SPAM"\]/.test(cs) && /- OBSCENE:/.test(cs) && /- SPAM:/.test(cs), "text check covers crude language and advertising");
ok(/A single mild swear word in an ordinary notice is ok/.test(cs), "ordinary swearing is not stopped");

const gate = read("src/ui/PublicReadyGate.tsx");
ok(/fetchPublicCheck\(reportId, withText\)/.test(gate) && /POLL_MS/.test(gate), "gate checks and polls while a photo waits");
ok(/removeReportImage\(reportId, path\)/.test(gate) && /uploadReportImage\(reportId, uri, 0\)/.test(gate), "replace or leave out a held photo");
ok(/editReportId: reportId/.test(gate), "correct the text in the edit form");
for (const f of ["app/geo-alert-create.tsx", "app/area-visibility-create.tsx"]) {
  const s = read(f);
  ok(/<PublicReadyGate reportId=\{reportId\} onReadyChange=\{setPublicReady\} \/>/.test(s) && /publicReady/.test(s.replace(/setPublicReady/g, "")), `${f}: buy waits for the gate`);
}
const reg = read("app/(report)/register.tsx");
ok(/setLockedUntil\(typeof j\.locked_until === "string"/.test(reg) && /images\.length < maxNewImages && !lockedUntil/.test(reg) && /\(!lockedUntil \|\| img\.held\)/.test(reg), "edit form locks photos and item");

const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
const keys = [...no.matchAll(/"(publicGate\.[A-Za-z._]+)":/g)].map((m) => m[1]);
ok(keys.length >= 29, "gate texts");
for (const k of keys) ok(en.includes(`"${k}":`), `${k} in English`);
for (const f of ["terms.no.html", "terms.en.html"]) ok(/låses bildene, tittelen og kategorien|the photos, title and category are locked/.test(read(`server/legal/${f}`)), `${f}: lock in the terms`);
// T1.9EV: the area-alert view shows the checked photos large.
{
  const geo = read("server/routes/geoAlertDelivery.js");
  ok(/publicPhotoUrls\(supaAdmin, report\.id\)/.test(geo) && /mapCenter, photos,(?: why,)? recipientStatus/.test(geo), "area-alert view returns visible photos");
  const lib = read("server/lib/publicReadiness.js");
  ok(/status !== "HELD" && !\(strict && !status\)/.test(lib), "only checked, not held photos");
  const view = read("app/area-alert/[id].tsx");
  ok(/<Image source=\{\{ uri: photos\[0\] \}\} style=\{styles\.photo\} resizeMode="contain" \/>/.test(view) && /<ImageViewing/.test(view), "photo large, whole, tap for full screen");
}
console.log(`T1_9ER_OK: ${n} checks passed`);
