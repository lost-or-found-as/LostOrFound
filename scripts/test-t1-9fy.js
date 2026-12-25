// scripts/test-t1-9fy.js
// T1.9FY: read state of chats is kept per account, so two accounts on one phone do not share it.
//   node .\scripts\test-t1-9fy.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const src = read("src/lib/unread.ts");
ok(/const keyFor = \(userId: string\) => `\$\{LEGACY_KEY\}\.\$\{userId\}`;/.test(src), "one key per account");
ok(/const own = await readMap\(keyFor\(userId\)\);\s*if \(own\) return own;/.test(src), "own map first");
ok(/return \(await readMap\(LEGACY_KEY\)\) \?\? \{\};/.test(src), "old shared map as the starting point");
ok(/AsyncStorage\.setItem\(userId \? keyFor\(userId\) : LEGACY_KEY/.test(src), "writes go to the account's map");
ok(/noticesChanged\(\)/.test(src), "counts still update at once");
for (const f of ["src/lib/homeSummary.ts", "src/lib/inbox.ts", "app/chat/[matchId].tsx"])
  ok(read(f).includes('from "') && /unread"/.test(read(f)), `${f} uses the shared helper`);
console.log(`T1.9FY OK (${n} checks)`);
