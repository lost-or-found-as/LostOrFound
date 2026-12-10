// scripts/test-t1-9dd.js
// T1.9DD: no dictionary suggestions or autocorrect in the item search, brand, size, pet name and
// breed fields (names, not words); description and place keep them.
//   node .\scripts\test-t1-9dd.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "app/(report)/register.tsx"), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
for (const [field, label] of [['setField("brand", v)', "brand"], ['setField("petName", v)', "pet name"], ['setField("petBreed", v)', "breed"], ['setField("itemSize", v.slice(0, 30))', "size"], ["onChangeText={setQuery}", "item search"]]) {
  const at = src.indexOf(field);
  const after = src.slice(at, at + 260);
  ok(at > 0 && /autoCorrect=\{false\}/.test(after) && /spellCheck=\{false\}/.test(after), `${label}: no autocorrect or spell check`);
}
const desc = src.slice(src.indexOf('setField("description", v)'), src.indexOf('setField("description", v)') + 200);
ok(!/autoCorrect=\{false\}/.test(desc), "description keeps autocorrect");
console.log(`T1.9DD OK (${n} checks)`);
