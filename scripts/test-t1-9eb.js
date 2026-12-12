// scripts/test-t1-9eb.js
// T1.9EB: 25 ordinary photos were held with reason OTHER because the check's answer could not be
// read. Answers with extra words or cut short after the verdict are now read, the reply may be
// longer, the start of an unreadable answer is logged, and the held photos are checked again.
//   node .\scripts\test-t1-9eb.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n += 1; };

const im = require(path.join(root, "server/lib/imageModeration.js"));
eq(im.parseVerdict('{"public_ok":true,"reason":null}'), { status: "OK", reason: null }, "plain ok");
eq(im.parseVerdict('```json\n{"public_ok": true, "reason": null}\n```'), { status: "OK", reason: null }, "fenced ok");
eq(im.parseVerdict('Here is my answer: {"public_ok": true, "reason": null, "note": "a dog'), { status: "OK", reason: null }, "cut off after the verdict");
eq(im.parseVerdict('{"public_ok": false, "reason": "PERSON", "note": "face'), { status: "HELD", reason: "PERSON" }, "cut off held keeps the reason");
eq(im.parseVerdict("I can't help with that."), null, "still no verdict when there is none");

const src = read("server/lib/imageModeration.js");
ok(/max_tokens: 1024,/.test(src), "T1.9EF: ample room for the reply");
ok(/unreadable answer \(stop_reason .*blocks \$\{kinds\}\), held: \$\{said\}/.test(src), "start and block types of an unreadable answer are logged");

const sql = read("supabase/migrations/20261212110000_t1_9eb_recheck_held_photos.sql");
ok(/set moderation_status = null/.test(sql) && /moderation_reason = 'OTHER'/.test(sql), "held OTHER photos go back to unchecked");
ok(/>= timestamptz '2026-12-03 00:00:00\+00'/.test(sql) && /<  timestamptz '2026-12-13 00:00:00\+00'/.test(sql), "only the window");
ok(/from storage\.objects o/.test(sql), "only photos whose file exists");

console.log(`T1_9EB_OK: ${n} checks passed`);
