// scripts/test-t1-9cv.js
// T1.9CV: «Ofte stilte spørsmål» in the app (Profile → FAQ), open to guests, every question in
// Norwegian and English, and the button names in the answers match the app.
//   node .\scripts\test-t1-9cv.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const strings = (f) => {
  const out = {};
  for (const m of read(f).matchAll(/^\s*"([a-zA-Z0-9_.]+)":\s*"((?:[^"\\]|\\.)*)",?\s*$/gm)) out[m[1]] = JSON.parse(`"${m[2]}"`);
  return out;
};
const no = strings("src/i18n/locales/no.ts");
const en = strings("src/i18n/locales/en.ts");
const faqKeys = (o) => Object.keys(o).filter((k) => k.startsWith("faq.")).sort();
assert.deepStrictEqual(faqKeys(no), faqKeys(en), "faq keys no/en");
n++;
ok(faqKeys(no).length >= 80, "all questions are there");

const screen = read("app/faq.tsx");
const used = [...screen.matchAll(/"(faq\.[a-z.]+)"/g)].map((m) => m[1]);
for (const k of used) ok(no[k] && en[k], `${k} exists`);
ok(used.filter((k) => k.endsWith(".q")).length === used.filter((k) => k.endsWith(".a")).length, "every question has an answer");
ok(/mailto:\$\{SUPPORT_EMAIL\}/.test(screen) && /support@lostorfound\.app/.test(screen), "support address");
ok(/router\.push\("\/feedback"\)/.test(screen), "write to us opens feedback");
ok(/accessibilityState=\{\{ expanded: open \}\}/.test(screen), "questions announce open or closed");

const profile = read("app/(tabs)/profile.tsx");
ok(/key: "faq"[^\n]*router\.push\("\/faq"\), guestOk: true/.test(profile), "in Profile, also for guests");
ok(no["profile.faq"] && en["profile.faq"], "menu text");

// Answers name buttons the way the app does.
const quoted = (s) => [...s.matchAll(/«([^»]+)»/g)].map((m) => m[1]);
const app = (o) => new Set(Object.values(o));
for (const [loc, all] of [[no, app(no)], [en, app(en)]]) {
  for (const k of faqKeys(loc).filter((x) => x.endsWith(".a"))) {
    for (const label of quoted(loc[k])) ok(all.has(label), `${k}: «${label}» is a label in the app`);
  }
}
ok(no["faq.account.push.a"].includes(`Profil → ${no["profile.pushNotifications"]}`), "menu name for notifications");
ok(en["faq.account.push.a"].includes(`Profile → ${en["profile.pushNotifications"]}`), "menu name for notifications (en)");
ok(!/\[Notat/.test(JSON.stringify(no)), "no notes for Kjetil in the app");

console.log(`T1.9CV OK (${n} checks)`);
