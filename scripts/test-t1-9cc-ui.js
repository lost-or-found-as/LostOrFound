// scripts/test-t1-9cc-ui.js
// T1.9CC: tester feedback 3 Dec: a new area gets a name instead of an error, the handover tools are
// hidden, the thank-you card opens from a button, the helper line reads as a plain fact, and the
// red counts update as soon as a notice or chat is read.
//   node .\scripts\test-t1-9cc-ui.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const areas = read("app/alert-areas.tsx");
ok(/const areaName = name\.trim\(\) \|\| t\("alertAreas\.defaultName"/.test(areas) && /name: areaName,/.test(areas), "a new area gets a name");
ok(!/title: t\("alertAreas\.nameRequired"\) \}\)/.test(areas), "no name error on save");

const trust = read("src/ui/TrustPanel.tsx");
ok(/const SHOW_HANDOVER_TOOLS = false;/.test(trust) && /if \(!state\.canHandOver \|\| !SHOW_HANDOVER_TOOLS\) return null;/.test(trust), "handover tools hidden");
ok(/if \(!thanksOpen\) \{[\s\S]{0,200}trust\.thanksOpen/.test(trust), "thank-you card behind a button");

const badge = read("src/ui/HelperBadge.tsx");
ok(/if \(!helper \|\| !\(helper\.returns > 0\)\) return null;/.test(badge) && /bonus\.returnedBefore/.test(badge), "helper line only with returns, as plain text");

ok(/noticesChanged\(\);/.test(read("app/notifications.tsx")) && /noticesChanged\(\)/.test(read("src/lib/unread.ts")), "reading reports the change");
ok(/return onNoticesChanged\(\(\) => void refreshUnread\(\)\);/.test(read("app/(tabs)/_layout.tsx")), "tabs update at once");

for (const lang of ["no", "en"]) {
  const s = read(`src/i18n/locales/${lang}.ts`);
  for (const key of ["alertAreas.defaultName", "trust.thanksOpen", "bonus.returnedBefore"]) ok(s.includes(`"${key}":`), `${key} in ${lang}`);
}
console.log(`OK: T1.9CC ui ${n} checks`);
