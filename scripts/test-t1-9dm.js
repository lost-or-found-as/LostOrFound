// scripts/test-t1-9dm.js
// T1.9DM: the Stories picture (1080 × 1920) with photo, facts and a QR code, and «Del som bilde».
//   node .\scripts\test-t1-9dm.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const sc = require(path.join(root, "server/lib/shareCard.js"));
ok(sc.SW === 1080 && sc.SH === 1920, "Stories size");
const svg = sc.storySvg({ kind: "LOST", kicker: "Savnet", heading: "Har du sett Pusur?", meta: "Grå katt · Nordstrand", ask: "Si fra i appen.", scan: "Skann koden", photo: "data:image/png;base64,AAAA", qr: "data:image/png;base64,BBBB" });
ok(/width="1080" height="1920"/.test(svg) && /SAVNET/.test(svg) && /Har du sett Pusur\?/.test(svg), "facts on the picture");
ok(/clip-path="url\(#pc\)"/.test(svg) && /BBBB/.test(svg) && /lostorfound\.app/.test(svg), "photo, QR and address");
ok(/&lt;b&gt;/.test(sc.storySvg({ heading: "<b>" })), "text is escaped");
ok(!/data:image/.test(sc.storySvg({ kind: "HOME", heading: "x" }).replace(/href="data:image\/png;base64,[^"]{100,}"/, "")), "no photo and no QR: only the logo");
for (const k of ["LOST", "FOUND", "HOME"]) ok(new RegExp(`fill="${sc.STORY_BG[k]}"`).test(sc.storySvg({ kind: k, heading: "x" })), `background ${k}`);

const route = read("server/routes/share.js");
ok(/router\.get\("\/:token\/story\.png"/.test(route) && /shareCard\.renderPng\(shareCard\.storySvg\(/.test(route) && /shareCard\.SW\)/.test(route), "route renders at full width");
ok(/const kind = shareKind\(report\);\s*if \(!kind\) return res\.status\(404\)/.test(route.slice(route.indexOf("story.png"))), "only shareable cases");
ok(/toDataURL\(`\$\{publicBase\(req\)\}\/s\//.test(route), "QR points at the page");
for (const l of ["no", "en"]) {
  const j = JSON.parse(read(`server/locales/${l}.json`));
  ok(!!j["share.story.scan"] && !!j["share.story.scanHome"], `${l} scan texts`);
}

ok(/story: `\$\{base\}\/story\.png\?lang=\$\{lang\}&v=\$\{v\}`/.test(read("src/lib/reportShare.ts")), "app knows the address");
const sheet = read("src/ui/ShareCaseSheet.tsx");
ok(/File\.downloadFileAsync\(storyUrl, new File\(Paths\.cache/.test(sheet) && /Share\.share\(\{ url: file\.uri \}\)/.test(sheet), "iPhone: picture to the share sheet");
ok(/WebBrowser\.openBrowserAsync\(storyUrl\)/.test(sheet), "Android and failures: open the picture");
ok(/storyUrl=\{shareSheet\?\.story \?\? ""\}/.test(read("app/report-details/[id].tsx")), "case passes the address");
const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
for (const k of ["shareSheet.story", "shareSheet.storyHint"]) ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), k);

console.log(`OK: T1.9DM Stories picture ${n} checks`);
