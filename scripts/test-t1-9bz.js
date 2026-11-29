// scripts/test-t1-9bz.js
// T1.9BZ: tab bar on the main screens. Five tabs (Forside, Mine saker, Meldinger, Varsler,
// Profil); the three middle screens render inside their tabs without a back button; "+ Registrer"
// is gone (registering starts on Forside); the active tab is the logo blue with a pill and red
// counts for unread; Mine saker without register buttons; bigger logo and name on Forside.
//   node .\scripts\test-t1-9bz.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const tabs = read("app/(tabs)/_layout.tsx");
const order = ["index", "cases", "inbox", "alerts", "profile"].map((name) => tabs.indexOf(`name="${name}"`));
ok(order.every((i) => i > 0) && order.every((v, i, a) => i === 0 || a[i - 1] < v), "five tabs in order");
ok(/name="report" options=\{\{ href: null \}\}/.test(tabs) && !/router\.push\("\/start"\)/.test(tabs), "no + Registrer tab");
ok(/tabBarActiveTintColor: theme\.colors\.brand/.test(tabs) && /pillOn: \{\s*backgroundColor: theme\.colors\.brandSoft/.test(tabs), "logo blue with a pill");
ok(/tabBarBadge: badgeText\(unreadChats\)/.test(tabs) && /tabBarBadge: badgeText\(unreadCount\)/.test(tabs), "red counts on Meldinger and Varsler");
ok(/if \(!session \|\| isGuest\)/.test(tabs), "guests fetch no counts");
ok(/brand: "#3150CD"/.test(read("src/ui/theme.ts")), "brand colour from the logo");

for (const [file, screen] of [["cases", "my-reports"], ["inbox", "messages"], ["alerts", "notifications"]]) {
  const s = read(`app/(tabs)/${file}.tsx`);
  ok(new RegExp(`from "\\.\\./${screen}"`).test(s) && /<InTab>/.test(s) && !/Redirect|router\.push/.test(s), `${file} shows ${screen} inside the tab`);
}
ok(/const back = useInTab\(\) \? undefined : onBack;/.test(read("src/ui/kit/ScreenHeader.tsx")), "no back button on a tab");
ok(/const inTab = useInTab\(\);/.test(read("src/ui/AccountRequired.tsx")), "account view without back on a tab");

// Links go to the tabs, so the bar stays.
const pushes = ["app/(tabs)/index.tsx", "app/(tabs)/profile.tsx", "app/(tabs)/matches.tsx", "app/area-alert/[id].tsx", "src/lib/pushNotifications.ts"].map(read).join("\n");
ok(!/router\.push\("\/(my-reports|messages|notifications)"\)/.test(pushes) && !/pathname: "\/(my-reports|notifications|messages)"/.test(pushes), "no links to the stand-alone screens");
ok(/pathname: "\/cases", params: \{ section/.test(read("src/lib/pushNotifications.ts")) && /pathname: "\/alerts", params: \{ tab: "nearby" \}/.test(read("src/lib/pushNotifications.ts")), "push notices open the tabs");

// Mine saker without register buttons.
const cases = read("app/my-reports.tsx");
ok(/body=\{t\("cases\.empty\.activeBodyHome"\)\}/.test(cases) && !/dashboard\.lostCta/.test(cases), "Mine saker points to Forside");
for (const lang of ["no", "en"]) ok(read(`src/i18n/locales/${lang}.ts`).includes(`"cases.empty.activeBodyHome":`), `hint in ${lang}`);
ok(/"tabs\.home": "Forside"/.test(read("src/i18n/locales/no.ts")), "Forside in Norwegian");

// Forside.
const home = read("app/(tabs)/index.tsx");
ok(/logo: \{ width: 72, height: 72/.test(home) && /fontSize: 32 \}/.test(home), "logo 72, name 32");

console.log(`OK: T1.9BZ ${n} checks`);
