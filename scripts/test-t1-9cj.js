// scripts/test-t1-9cj.js
// T1.9CJ: Facebook sharing (sketch «Facebook-deling»): Open Graph on the share page, a 1200 × 630
// share picture, store buttons, «Kom hjem» for solved cases, and the share sheet in the app.
//   node .\scripts\test-t1-9cj.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const sp = require(path.join(root, "server/lib/sharePage.js"));
const lost = { id: "r1", type: "LOST", status: "ACTIVE", category: "BAGS_WALLETS", subcategory_key: "WALLET", color: "black", location_label: "Thorvald Meyers gate 1, 0555 Oslo", occurred_at: "2026-12-05T10:00:00Z", description: "Ring 912 34 567", reward_amount: 500 };
const og = { title: "Savnet: Lommebok", description: "Oslo", url: "https://api.lostorfound.app/s/abc?lang=no", image: "https://api.lostorfound.app/s/abc/card.png?lang=no&v=open" };
const page = sp.renderSharePage({ report: lost, lang: "no", photoUrl: null, posterUrl: "p", reportUrl: "r", og });
ok(/<meta property="og:image" content="https:\/\/api\.lostorfound\.app\/s\/abc\/card\.png/.test(page), "og:image");
ok(/<meta property="og:title"/.test(page) && /twitter:card" content="summary_large_image"/.test(page), "og:title and large card");
ok(/og:image:width" content="1200"/.test(page), "picture size given");
// T1.9CM: the store box has its own dark colours (light box with light text was unreadable in dark mode).
ok(/@media \(prefers-color-scheme: dark\)\{\.get\{background:#17203A/.test(page), "store box readable in dark mode");
ok(/apps\.apple\.com\/app\/id6778803831/.test(page), "App Store button");
ok(!/play\.google\.com/.test(sp.storeLinks("no", {})), "no Google Play button before the listing exists");
ok(/play\.google\.com/.test(sp.storeLinks("no", { PLAY_STORE_URL: "https://play.google.com/store/apps/details?id=com.kjfok.lostorfound" })), "Google Play button when set");
ok(!/"><script/.test(sp.ogTags({ title: '"><script>', image: "x" })), "og values escaped");

const t = sp.shareText(lost, "no", "LOST");
ok(/Oslo/.test(t.meta) && !/Thorvald/.test(t.meta), "area only, never the street");
ok(!/912/.test(JSON.stringify(t)) && !/500/.test(JSON.stringify(t)), "no description or reward on the card");
const home = sp.shareText({ ...lost, status: "CLOSED", solved_at: "2026-12-07T10:00:00Z" }, "no", "HOME");
ok(home.kicker === "Kom hjem" && /løst/.test(home.meta), "Kom hjem texts");
const homePage = sp.renderHomePage({ report: { ...lost, solved_at: "2026-12-07T10:00:00Z" }, lang: "en", photoUrl: null, og });
ok(/Back home/.test(homePage) && /App Store/.test(homePage), "good news page in English with store buttons");

const card = require(path.join(root, "server/lib/shareCard.js"));
const lines = card.wrap("Nøkkelknippe med rød brikke og Volvo-nøkkel og mer tekst her", 19, 3);
ok(lines.length === 3 && /…$/.test(lines[2]), "long names are cut with …");
const svg = card.cardSvg({ kind: "LOST", kicker: "Savnet", heading: "Svart lommebok", meta: "Oslo · 5. desember", ask: t.ask, footer: "lostorfound.app" });
ok(/width="1200" height="630"/.test(svg) && /SAVNET/.test(svg) && /Svart lommebok/.test(svg), "1200 × 630 with kicker and name");
ok(!/<script/i.test(card.cardSvg({ heading: "<script>x</script>" })), "card text escaped");
ok(fs.existsSync(path.join(root, "server/assets/fonts/Inter_800ExtraBold.ttf")) && fs.existsSync(path.join(root, "server/assets/fonts/Inter-OFL.txt")), "font and its licence shipped");

const routes = read("server/routes/share.js");
ok(/router\.get\("\/:token\/card\.png"/.test(routes) && /Cache-Control", "public, max-age=3600"/.test(routes), "picture route, cached");
ok(/eq\("moderation_status", "OK"\)/.test(routes.slice(routes.indexOf("photoDataUri"))), "only checked photos on the card");
ok(/isHome\(report\) && !isOpen\(report\)/.test(routes), "solved case shows the good news page");
ok(/solved_at: now/.test(read("server/lib/resolutionCore.js")), "solving marks solved_at");
ok(/report\.status !== "ACTIVE" && !report\.solved_at/.test(read("server/routes/reports.js")), "a solved case can be shared");
ok(/add column if not exists solved_at/.test(read("supabase/migrations/20261206200000_t1_9cj_solved_at.sql")), "migration");

const sheet = read("src/ui/ShareCaseSheet.tsx");
ok(/shareSheet\.facebook/.test(sheet) && /Share\.share\(\{ url: pageUrl, message \}\)/.test(sheet), "Facebook button uses the share sheet with the link");
const rd = read("app/report-details/[id].tsx");
ok(/<ShareCaseSheet/.test(rd) && /canShareHome/.test(rd), "share sheet and good news on the case");
for (const l of ["no", "en"]) {
  const loc = read(`src/i18n/locales/${l}.ts`);
  for (const k of ["shareSheet.facebook", "shareSheet.tip", "caseDetail.shareHome.button", "caseDetail.shareHome.message"]) ok(loc.includes(`"${k}"`), `${l}: ${k}`);
}
for (const l of ["no", "en", "de"]) {
  const s = JSON.parse(read(`server/locales/${l}.json`));
  for (const k of ["share.getTitle", "share.home.kicker", "share.card.ask", "share.card.askFound"]) ok(typeof s[k] === "string", `${l}: ${k}`);
}
console.log(`test-t1-9cj: ${n} checks passed`);
