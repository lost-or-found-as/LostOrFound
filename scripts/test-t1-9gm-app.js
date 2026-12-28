// scripts/test-t1-9gm-app.js
// T1.9GM (app, 1.0.1): admin screen for held photos, menu row, 2FA target and texts.
//   node .\scripts\test-t1-9gm-app.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const lib = read("src/lib/heldPhotosAdmin.ts");
ok(lib.includes('safetyRequest<{ items: HeldPhoto[] }>("/admin/held-photos")'), "list call");
ok(lib.includes("/admin/held-photos/${encodeURIComponent(id)}/decide") && lib.includes("JSON.stringify({ action })"), "decide call");
const screen = read("app/held-photos.tsx");
ok(screen.includes('decide(item, "KEEP")') && screen.includes('decide(confirmRelease, "RELEASE")'), "both actions");
ok(screen.includes("<ConfirmSheet") && screen.includes('t("heldPhotos.releaseBody")'), "release is confirmed first");
ok(screen.includes('params: { next: "/held-photos" }'), "2FA redirect");
ok(screen.includes("<ImageViewing"), "full-size photo");
ok(read("app/(tabs)/profile.tsx").includes('onPress: () => openAdmin("/held-photos")'), "menu row");
ok(read("app/admin-mfa.tsx").includes('"/held-photos"'), "2FA target");
const keys = ["profile.adminHeldPhotos", "heldPhotos.title", "heldPhotos.intro", "heldPhotos.empty", "heldPhotos.loadError", "heldPhotos.updateError",
  "heldPhotos.keep", "heldPhotos.release", "heldPhotos.releaseTitle", "heldPhotos.releaseBody", "heldPhotos.openPhoto", "heldPhotos.tapHint",
  "heldPhotos.reason.PERSON", "heldPhotos.reason.NUDITY", "heldPhotos.reason.DOCUMENT", "heldPhotos.reason.VIOLENCE", "heldPhotos.reason.OTHER"];
for (const lang of ["en", "no", "sv"]) {
  const loc = read(`src/i18n/locales/${lang}.ts`);
  for (const k of keys) ok(loc.includes(`  "${k}": "`), `${lang}: ${k}`);
}
ok(read("src/i18n/locales/no.ts").includes('"heldPhotos.release": "Slipp fri"') && read("src/i18n/locales/no.ts").includes('"heldPhotos.keep": "Behold skjult"'), "no: button texts");
console.log(`T1.9GM app OK (${n} checks)`);
