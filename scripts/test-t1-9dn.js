// scripts/test-t1-9dn.js
// T1.9DN: store review prompt, Android file sharing and app-icon quick actions, each used only in
// builds that have the native module (OTA updates also reach older 1.0.0 builds).
//   node .\scripts\test-t1-9dn.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const pkg = JSON.parse(read("package.json"));
for (const p of ["expo-store-review", "expo-sharing", "expo-quick-actions"]) ok(!!pkg.dependencies[p], `${p} installed`);

const ne = read("src/lib/nativeExtras.ts");
ok(/requireOptionalNativeModule\(name\)/.test(ne) && /if \(!hasNative\(nativeName\)\) return null/.test(ne), "native part checked before loading");
for (const p of ["expo-store-review", "expo-sharing", "expo-quick-actions"]) ok(ne.includes(`() => require("${p}")`), `${p} loaded lazily`);
ok(!/^import .* from "expo-(store-review|sharing|quick-actions)/m.test(ne), "never imported at the top");
for (const f of ["src/lib/reviewPrompt.ts", "src/lib/quickActions.ts", "src/ui/ShareCaseSheet.tsx", "app/_layout.tsx", "app/report-details/[id].tsx"])
  ok(!/from "expo-(store-review|sharing|quick-actions)/.test(read(f)), `${f}: no direct import`);
// The native module names must match the installed packages.
const names = { "expo-store-review": "ExpoStoreReview", "expo-sharing": "ExpoSharing", "expo-quick-actions": "ExpoQuickActions" };
for (const [p, name] of Object.entries(names)) {
  ok(ne.includes(`"${name}"`), `${name} named`);
  const dir = path.join(root, "node_modules", p, "build");
  if (fs.existsSync(dir)) {
    const all = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    ok(all.includes(`'${name}'`) || all.includes(`"${name}"`) || all.includes(`?.${name}`), `${p} really uses ${name}`);
  }
}

const rp = read("src/lib/reviewPrompt.ts");
ok(/if \(await AsyncStorage\.getItem\(REVIEW_KEY\)\) return false/.test(rp) && /isAvailableAsync/.test(rp) && /requestReview\(\)/.test(rp), "asked once, only where available");
ok(/<ReviewAsk active=\{lost && solved\} \/>/.test(read("app/report-details/[id].tsx")), "after a solved lost case");

const qa = read("src/lib/quickActions.ts");
ok(/register\?type=FOUND/.test(qa) && /register\?type=LOST/.test(qa) && /"\/my-reports"/.test(qa), "three actions");
ok(/href\.startsWith\("\/"\)/.test(qa), "only app routes are opened");
ok(/router\.navigate\(pendingHref as any\)/.test(qa) && /initialHandled = true/.test(qa), "T1.9DS: jump after navigation is ready, start action once");
ok(/pendingHref = href;/.test(qa) && /for \(const ms of \[0, 400, 1200, 2500\]\)/.test(qa) && /AppState\.addEventListener\("change"/.test(qa) && /pathOf\(pendingHref\) === currentPath/.test(qa), "T1.9EA: the jump is kept and retried until the app is on the screen");
ok(/useQuickActionNavigation\(\)/.test(read("app/(tabs)/_layout.tsx")), "T1.9DS: handled in the tab layout");
ok(/useQuickActionItems\(t, language\)/.test(read("app/_layout.tsx")), "set up at start");
const sheet = read("src/ui/ShareCaseSheet.tsx");
ok(/sharing\.shareAsync\(file\.uri, \{ mimeType: "image\/png"/.test(sheet), "Android shares the file when it can");

const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
for (const k of ["quickActions.found", "quickActions.lost", "quickActions.mine"]) ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), k);

const plugins = JSON.parse(read("app.json")).expo.plugins;
ok(plugins.includes("expo-sharing") && plugins.includes("expo-quick-actions"), "config plugins added");

console.log(`OK: T1.9DN native extras ${n} checks`);
