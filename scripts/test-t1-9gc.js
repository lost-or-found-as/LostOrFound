// scripts/test-t1-9gc.js
// T1.9GC: version 1.0.1 has its own runtime: the app version counts in the fingerprint, so an
// OTA made for 1.0.1 never reaches the 1.0.0 build (29 / 11).
//   node .\scripts\test-t1-9gc.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const app = JSON.parse(read("app.json")).expo;
ok(app.version === "1.0.1", "version 1.0.1");
ok(app.runtimeVersion && app.runtimeVersion.policy === "fingerprint", "runtime from the fingerprint");

const cfg = read("fingerprint.config.js");
ok(cfg.includes('ignorePaths: ["../eas-environment-secrets/**"]'), "secrets folder still left out");
ok(cfg.includes("sourceSkips: DEFAULT_SOURCE_SKIPS & ~SourceSkips.ExpoConfigVersions"), "version counts");

// The computed value needs the app packages. The check on GitHub does not install them; the text
// check above still runs there.
const expoFingerprint = path.join(root, "node_modules/expo/fingerprint.js");
if (fs.existsSync(expoFingerprint)) {
  const { DEFAULT_SOURCE_SKIPS, SourceSkips } = require(expoFingerprint);
  const config = require(path.join(root, "fingerprint.config.js"));
  ok((config.sourceSkips & SourceSkips.ExpoConfigVersions) === 0, "versions not skipped");
  ok((config.sourceSkips | SourceSkips.ExpoConfigVersions) === DEFAULT_SOURCE_SKIPS, "everything else as the default");
}
console.log(`T1.9GC OK (${n} checks)`);
