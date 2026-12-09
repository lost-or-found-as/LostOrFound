// scripts/test-t1-9cx.js
// T1.9CX: the phone's own permission questions (camera, photos, location) say why, in Norwegian
// and English. Comes with the next native build. No microphone permission.
// The locale files hold only an "ios" block: Android shows its own system texts.
//   node .\scripts\test-t1-9cx.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const json = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// iOS only: flat keys would also become Android strings.xml entries and fail lint (ExtraTranslation).
const enFile = json("src/i18n/native/en.json");
const nbFile = json("src/i18n/native/nb.json");
ok(Object.keys(enFile).join() === "ios" && Object.keys(nbFile).join() === "ios", "texts sit under ios, not shared with Android");
const en = enFile.ios;
const nb = nbFile.ios;
const keys = ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSLocationWhenInUseUsageDescription"];
ok(JSON.stringify(Object.keys(en).sort()) === JSON.stringify(Object.keys(nb).sort()), "nb/en same keys");
for (const k of keys) ok(en[k] && nb[k] && en[k] !== nb[k], `${k} in both languages`);

const expo = json("app.json").expo;
ok(expo.locales?.en === "./src/i18n/native/en.json" && expo.locales?.nb === "./src/i18n/native/nb.json", "iOS uses the files");
for (const k of keys) ok(expo.ios.infoPlist[k] === en[k], `${k}: app.json default is the English text`);
const plugin = (name) => expo.plugins.find((p) => (Array.isArray(p) ? p[0] : p) === name);
const picker = plugin("expo-image-picker");
ok(Array.isArray(picker) && picker[1].microphonePermission === false, "no microphone");
ok(picker[1].cameraPermission === en.NSCameraUsageDescription && picker[1].photosPermission === en.NSPhotoLibraryUsageDescription, "picker texts match");
ok(plugin("expo-location")[1].locationWhenInUsePermission === en.NSLocationWhenInUseUsageDescription, "location text matches");

console.log(`T1.9CX OK (${n} checks)`);
