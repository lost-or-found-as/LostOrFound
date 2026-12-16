// scripts/test-t1-9ex.js
// T1.9EX (tester, Honor Magic 7 Lite, 16.12): with the phone in dark mode every Google map was
// black. react-native-maps follows the system colour scheme unless told otherwise, so every map is
// set to the light scheme (the app itself is light only).
//   node .\scripts\test-t1-9ex.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
let n = 0;
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel);
    else if (rel.endsWith(".tsx")) files.push(rel);
  }
})("app");
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel);
    else if (rel.endsWith(".tsx")) files.push(rel);
  }
})("src");
for (const f of files) {
  const s = fs.readFileSync(path.join(root, f), "utf8");
  for (const m of s.matchAll(/^\s*<MapView(?=[\s>])([^]*?)>/gm)) {
    assert.ok(/userInterfaceStyle="light"/.test(m[0]), `${f}: a map without the light scheme`);
    n += 1;
  }
}
assert.ok(n >= 13, "maps found");
console.log(`T1_9EX_OK: ${n} checks passed`);
