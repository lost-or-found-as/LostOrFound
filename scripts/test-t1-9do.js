// scripts/test-t1-9do.js
// T1.9DO: readable for older users, kept that way: no text under 12 pt (the tab badge number may be
// 11), text size never locked, a generous cap where a cap is needed, and every tappable element
// tells VoiceOver/TalkBack what it is.
//   node .\scripts\test-t1-9do.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

function walk(dir, out = []) {
  for (const f of fs.readdirSync(path.join(root, dir))) {
    const rel = path.join(dir, f);
    const st = fs.statSync(path.join(root, rel));
    if (st.isDirectory()) { if (f !== "node_modules") walk(rel, out); }
    else if (rel.endsWith(".tsx")) out.push(rel);
  }
  return out;
}
const files = [...walk("app"), ...walk("src")];
const small = [];
const locked = [];
const capped = [];
const noRole = [];
for (const f of files) {
  const s = fs.readFileSync(path.join(root, f), "utf8");
  for (const m of s.matchAll(/fontSize: (\d+)\b/g)) {
    const size = Number(m[1]);
    const line = s.slice(0, m.index).split("\n").length;
    const badge = f.replace(/\\/g, "/") === "app/(tabs)/_layout.tsx" && size === 11;
    if (size < 12 && !badge) small.push(`${f}:${line} (${size})`);
  }
  if (/allowFontScaling=\{false\}/.test(s)) locked.push(f);
  for (const m of s.matchAll(/maxFontSizeMultiplier=\{([\d.]+)\}/g)) if (Number(m[1]) < 1.3) capped.push(`${f} (${m[1]})`);
  const re = /<(Pressable|TouchableOpacity|TouchableHighlight)\b/g;
  let m;
  while ((m = re.exec(s))) {
    let depth = 0, j = m.index;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    const tag = s.slice(m.index, j);
    if (!/accessibilityRole=/.test(tag) && !/accessible=\{false\}/.test(tag)) noRole.push(`${f}:${s.slice(0, m.index).split("\n").length}`);
  }
}
ok(small.length === 0, `text under 12 pt: ${small.join(", ")}`);
ok(locked.length === 0, `text size locked: ${locked.join(", ")}`);
ok(capped.length === 0, `text size capped too hard: ${capped.join(", ")}`);
ok(noRole.length === 0, `tappable without a role: ${noRole.join(", ")}`);
ok(files.length > 50, "scanned the app");

console.log(`OK: T1.9DO readability ${n} checks (${files.length} files)`);
