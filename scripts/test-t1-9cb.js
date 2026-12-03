// scripts/test-t1-9cb.js
// T1.9CB: four tabs (Varsler has no tab); notices about your cases count on Mine saker, requests
// for help nearby count on Meldinger; both open the notice list from a row; "Jeg hjelper" is
// "Andres saker"; the report form has date and time only.
//   node .\scripts\test-t1-9cb.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const tabs = read("app/(tabs)/_layout.tsx");
ok(/name="alerts" options=\{\{ href: null \}\}/.test(tabs), "no Varsler tab");
ok(/setCaseNotices\(notices\.mine\)/.test(tabs) && /setInboxCount\(chats \+ notices\.nearby\)/.test(tabs), "mine on Mine saker, nearby on Meldinger");

const server = read("server/routes/notifications.js");
ok(/return res\.json\(\{ count: total, mine: Math\.max\(0, total - nearby\), nearby \}\);/.test(server), "server splits the count");
ok(/body\?\.mine == null && body\?\.nearby == null\) return \{ mine: whole\(body\?\.count\), nearby: 0 \}/.test(read("src/lib/noticeCounts.ts")), "older servers still work");

ok(/pathname: "\/notifications", params: \{ tab: "nearby" \}/.test(read("app/messages.tsx")) && /filter !== "MINE"/.test(read("app/messages.tsx")), "Meldinger opens nearby notices");
ok(/pathname: "\/notifications", params: \{ tab: "mine" \}/.test(read("app/my-reports.tsx")), "Mine saker opens case notices");
ok(/router\.push\("\/notifications"\)/.test(read("src/lib/pushNotifications.ts")), "push opens the notice list");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
ok(/"messages\.filter\.helping": "Andres saker"/.test(no) && /"messages\.filter\.helping": "Others' cases"/.test(en), "Andres saker");
for (const key of ["messages.nearbyRow.title", "messages.nearbyRow.body", "messages.nearbyRow.new", "cases.noticesRow.title", "cases.noticesRow.body", "cases.noticesRow.new"])
  ok(no.includes(`"${key}":`) && en.includes(`"${key}":`), `${key} in both languages`);

const reg = read("app/(report)/register.tsx");
ok(!/register\.when\.today/.test(reg) && !/register\.when\.now/.test(reg) && !/register\.when\.longAgo/.test(reg), "date and time only");

// App icon number: pushes carry it, the app keeps it in step with the tab counts.
ok(/\.\.\.\(badge != null \? \{ badge \} : \{\}\)/.test(read("server/lib/userNotify.js")), "push carries the icon number");
ok(/setBadgeCountAsync\(notices\.mine \+ notices\.nearby \+ chats\)/.test(tabs) && /setBadgeCountAsync\(0\)/.test(tabs), "app sets the icon number");

console.log(`OK: T1.9CB ${n} checks`);
