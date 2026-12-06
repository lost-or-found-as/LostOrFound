// scripts/test-t1-9ch.js
// T1.9CH: build 22 crashed when a case was opened. PushAskSheet took useIsFocused from
// @react-navigation/native, but expo-router 58 ships its own copy of React Navigation, so the
// separate package found no navigation and threw. Navigation hooks come from expo-router only.
//   node .\scripts\test-t1-9ch.js
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
let n = 0;
const bad = [];
function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) {
      n++;
      const s = fs.readFileSync(path.join(root, rel), "utf8");
      if (/from\s+["']@react-navigation\//.test(s) || /require\(\s*["']@react-navigation\//.test(s)) bad.push(rel);
    }
  }
}
walk("app");
walk("src");
if (bad.length) {
  console.error("FAIL: import navigation hooks from expo-router, not @react-navigation:\n  " + bad.join("\n  "));
  process.exit(1);
}
if (!/useIsFocused \} from "expo-router"/.test(fs.readFileSync(path.join(root, "src/ui/PushAskSheet.tsx"), "utf8"))) {
  console.error("FAIL: PushAskSheet must take useIsFocused from expo-router");
  process.exit(1);
}
console.log(`test-t1-9ch: ${n} files checked, no @react-navigation imports`);
