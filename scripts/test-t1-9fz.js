// scripts/test-t1-9fz.js
// T1.9FZ: a quick action that starts the app does not show Forside on the way.
//   node .\scripts\test-t1-9fz.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const qa = read("src/lib/quickActions.ts");
ok(/function primeStartAction\(\)/.test(qa), "start action read before the first frame");
ok(/useState\(\(\) => \{\s*primeStartAction\(\);/.test(qa), "primed in the first render");
ok(/hrefOf\(launchActionModule\(\)\?\.takePending\?\.\(\)\)/.test(qa), "iOS kept action included");
ok(/setTimeout\(\(\) => setTimedOut\(true\), 3000\)/.test(qa), "cover never stays longer than 3 s");
ok(/return !!pendingHref && !timedOut;/.test(qa), "hook says when a jump is pending");
ok(/if \(pendingHref\) for \(const ms of \[0, 400, 1200, 2500\]\)/.test(qa), "primed jump retried");
const tabs = read("app/(tabs)/_layout.tsx");
ok(/const quickJumping = useQuickActionNavigation\(\);/.test(tabs), "tab layout uses it");
ok(/\{quickJumping && <View pointerEvents="none" style=\{styles\.quickCover\} \/>\}/.test(tabs), "Forside covered while jumping");
ok(/quickCover: \{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme\.colors\.bg \}/.test(tabs), "cover has the form's background");
console.log(`T1.9FZ OK (${n} checks)`);
