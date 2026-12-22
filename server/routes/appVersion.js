"use strict";
// T1.9FS: which app build is the newest and which is the oldest that still works, per platform.
// Set in Render without a new build: APP_LATEST_BUILD_IOS / _ANDROID, APP_MIN_BUILD_IOS / _ANDROID
// and APP_UPDATE_URL_IOS / _ANDROID (TestFlight or Play now, the stores after launch).
// Public and read-only: the app asks before anyone is signed in.
const express = require("express");
const router = express.Router();

const build = (v) => {
  const n = Number.parseInt(String(v ?? "").trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const url = (v) => {
  const s = String(v ?? "").trim();
  return /^(https:\/\/|itms-beta:\/\/|itms-apps:\/\/|market:\/\/)/.test(s) ? s : null;
};

function versionInfo(env = process.env) {
  const one = (p) => ({
    latestBuild: build(env[`APP_LATEST_BUILD_${p}`]),
    minBuild: build(env[`APP_MIN_BUILD_${p}`]),
    updateUrl: url(env[`APP_UPDATE_URL_${p}`]),
  });
  return { ios: one("IOS"), android: one("ANDROID") };
}

router.get("/version", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  return res.json(versionInfo());
});

module.exports = router;
module.exports.versionInfo = versionInfo;
