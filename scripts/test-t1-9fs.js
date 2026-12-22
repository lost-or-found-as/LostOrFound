// scripts/test-t1-9fs.js
// T1.9FS: the app tells the user about a newer build: a card on Home (can wait) or a full screen
// (must update). The server's numbers come from Render, so it can change without a new build.
//   node .\scripts\test-t1-9fs.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// Server: numbers from the environment, nothing else.
// Read from the file, not required: the repository check on GitHub runs without express installed.
const routeSrc = read("server/routes/appVersion.js");
const versionInfo = new Function(`${routeSrc.slice(routeSrc.indexOf("const build ="), routeSrc.indexOf("router.get("))}; return versionInfo;`)();
const info = versionInfo({ APP_LATEST_BUILD_IOS: "29", APP_MIN_BUILD_IOS: "20", APP_UPDATE_URL_IOS: "https://testflight.apple.com/join/abc", APP_LATEST_BUILD_ANDROID: "x", APP_UPDATE_URL_ANDROID: "javascript:alert(1)" });
ok(info.ios.latestBuild === 29 && info.ios.minBuild === 20 && info.ios.updateUrl === "https://testflight.apple.com/join/abc", "iOS numbers and link");
ok(info.android.latestBuild === null && info.android.updateUrl === null, "bad numbers and links are ignored");
ok(/app\.use\("\/app", appVersionRoutes\)/.test(read("server/index.js")), "mounted at /app");

// App: the decision.
const lib = read("src/lib/appUpdate.ts");
const src = lib.slice(lib.indexOf("export function decideUpdate"), lib.indexOf("function installedBuild"))
  .replace("export function", "function").replace(/: [A-Za-z| ]+\[?\]? \| null \| undefined/g, "").replace(/\(installed: number \| null, info, dismissedBuild: number \| null\): UpdateState/, "(installed, info, dismissedBuild)");
const NONE = { kind: "none", url: null, latestBuild: null };
const decide = new Function("NONE", `${src.replace(/: number \| null/g, "").replace(/: PlatformInfo/g, "").replace(/\): UpdateState/, ")")}; return decideUpdate;`)(NONE);
const p = { latestBuild: 29, minBuild: 20, updateUrl: "https://x" };
ok(decide(28, p, null).kind === "soft", "older than newest: card");
ok(decide(28, p, 29).kind === "none", "«Later» hides it for that build");
ok(decide(28, { ...p, latestBuild: 30 }, 29).kind === "soft", "an even newer build shows it again");
ok(decide(19, p, 29).kind === "forced", "older than oldest working: full screen, «Later» does not count");
ok(decide(29, p, null).kind === "none", "newest: nothing");
ok(decide(null, p, null).kind === "none" && decide(28, { ...p, updateUrl: null }, null).kind === "none", "no build number or no link: nothing");

ok(/Application\.nativeBuildVersion/.test(lib), "uses the store build number");
ok(/<UpdateRequired \/>/.test(read("app/_layout.tsx")), "full screen over the whole app");
ok(/<UpdateCard \/>/.test(read("app/(tabs)/index.tsx")), "card on Home");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
for (const k of ["update.soft.title", "update.soft.body", "update.forced.title", "update.forced.body", "update.open", "update.later"]) ok(no.includes(`"${k}"`) && en.includes(`"${k}"`), `locale ${k}`);

console.log(`OK: T1.9FS ${n} checks`);
