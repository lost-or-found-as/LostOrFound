// scripts/test-t1-9ec.js
// T1.9EC: on iPhone a quick action that starts the app never reached expo-quick-actions (the scene
// life cycle passes it as performActionFor before JavaScript listens), so the app opened Forside.
// Our own small module keeps the action until JavaScript takes it.
//   node .\scripts\test-t1-9ec.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const cfg = JSON.parse(read("modules/lof-launch-action/expo-module.config.json"));
ok(cfg.platforms.length === 1 && cfg.platforms[0] === "apple", "iOS only");
ok(cfg.apple.modules[0] === "LofLaunchActionModule" && cfg.apple.appDelegateSubscribers[0] === "LofLaunchActionAppDelegate", "module and app delegate subscriber linked");
const pod = read("modules/lof-launch-action/ios/LofLaunchAction.podspec");
ok(/s\.name\s+= 'LofLaunchAction'/.test(pod) && /s\.dependency 'ExpoModulesCore'/.test(pod), "podspec");
const swift = read("modules/lof-launch-action/ios/LofLaunchActionModule.swift");
ok(/performActionFor shortcutItem: UIApplicationShortcutItem/.test(swift) && /LofShortcutStore\.shared\.put\(shortcutItem\)/.test(swift) && /completionHandler\(true\)/.test(swift), "keeps the action from performActionFor");
ok(/launchOptions\?\[\.shortcutItem\]/.test(swift), "also from launch options");
ok(/Name\("LofLaunchAction"\)/.test(swift) && /Function\("takePending"\)/.test(swift) && /pending = nil/.test(swift), "taken once");
ok(/private let lock = NSLock\(\)/.test(swift), "guarded between threads");

const extras = read("src/lib/nativeExtras.ts");
ok(/requireOptionalNativeModule\("LofLaunchAction"\)/.test(extras), "checked before use (older builds have none)");
const qa = read("src/lib/quickActions.ts");
ok(/const takeKept = \(\) =>/.test(qa) && /launchActionModule\(\)\?\.takePending\?\.\(\)/.test(qa), "kept action taken");
ok(/takeKept\(\);\n/.test(qa) && /setTimeout\(takeKept, ms\)/.test(qa), "on mount and when the app comes to the front");
ok(/for \(const ms of \[0, 400, 1200, 2500\]\)/.test(qa), "jump retried up to 2.5 s");

console.log(`T1_9EC_OK: ${n} checks passed`);
