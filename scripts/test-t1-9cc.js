// scripts/test-t1-9cc.js
// T1.9CC: printed QR tags. The claim button shows only when unclaimed tags exist; an admin script
// makes a series of unclaimed codes and an A4 sheet (sample unless --confirm).
//   node .\scripts\test-t1-9cc.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

ok(/printedTags: !printed\.error && \(printed\.data \|\| \[\]\)\.length > 0/.test(read("server/routes/tags.js")), "server says whether printed tags exist");
const screen = read("app/tags.tsx");
ok(/\{printedTags && <Button label=\{t\("tags\.claim\.button"\)\}/.test(screen) && /setPrintedTags\(!!r\.printedTags\)/.test(screen), "claim button only with printed tags");
ok(/"tags\.claim\.button": "Har du et merke fra Lost or Found\? Skriv inn koden"/.test(read("src/i18n/locales/no.ts")), "new text");

const script = read("server/scripts/create-printed-tags.js");
ok(/owner_id: null/.test(script) && /if \(confirm\)/.test(script) && /PROVE/.test(script), "unclaimed codes, sample by default");
ok(/must be outside the repository/.test(script) && /MAX_COUNT = 500/.test(script), "safe output and a limit");

const { renderBatchSheet } = require(path.join(root, "server/lib/tagPage.js"));
const html = renderBatchSheet({ lang: "no", items: [{ code: "ABCDEFGH", qrSvg: "<svg></svg>" }, { code: "23456789", qrSvg: "<svg></svg>" }] });
ok((html.match(/class="s"/g) || []).length === 2 && /ABCD-EFGH/.test(html) && /2345-6789/.test(html), "one sticker per code");

console.log(`OK: T1.9CC ${n} checks`);
