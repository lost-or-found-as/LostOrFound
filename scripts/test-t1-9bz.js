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
// T1.9CB: Varsler lost its tab (four tabs).
const order = ["index", "cases", "inbox", "profile"].map((name) => tabs.indexOf(`name="${name}"`));
ok(order.every((i) => i > 0) && order.every((v, i, a) => i === 0 || a[i - 1] < v), "tabs in order");
ok(/name="report" options=\{\{ href: null \}\}/.test(tabs) && !/router\.push\("\/start"\)/.test(tabs), "no + Registrer tab");
ok(/tabBarActiveTintColor: theme\.colors\.brand/.test(tabs) && /pillOn: \{\s*backgroundColor: theme\.colors\.brandSoft/.test(tabs), "logo blue with a pill");
ok(/tabBarBadge: badgeText\(inboxCount\)/.test(tabs) && /tabBarBadge: badgeText\(caseNotices\)/.test(tabs), "red counts on Meldinger and Mine saker");
ok(/if \(!session \|\| isGuest\)/.test(tabs), "guests fetch no counts");
ok(/brand: "#3150CD"/.test(read("src/ui/theme.ts")), "brand colour from the logo");

for (const [file, screen] of [["cases", "my-reports"], ["inbox", "messages"], ["alerts", "notifications"]]) {
  const s = read(`app/(tabs)/${file}.tsx`);
  ok(new RegExp(`from "\\.\\./${screen}"`).test(s) && /<InTab( onBack=\{onBack\})?>/.test(s) && !/Redirect|router\.push/.test(s), `${file} shows ${screen} inside the tab`);
}
// T1.9CF: on a tab only the tab's own way back (from Profile) is shown.
ok(/const back = inTab \? tabBack : onBack;/.test(read("src/ui/kit/ScreenHeader.tsx")), "no back button on a tab");
ok(/const inTab = useInTab\(\);/.test(read("src/ui/AccountRequired.tsx")), "account view without back on a tab");

// Links go to the tabs, so the bar stays.
const pushes = ["app/(tabs)/index.tsx", "app/(tabs)/profile.tsx", "app/(tabs)/matches.tsx", "app/area-alert/[id].tsx", "src/lib/pushNotifications.ts"].map(read).join("\n");
// T1.9CB: the notice list (Varsler) is a stand-alone screen again; cases and messages are tabs.
ok(!/router\.push\("\/(my-reports|messages)"\)/.test(pushes) && !/pathname: "\/(my-reports|messages)"/.test(pushes), "no links to the stand-alone case and message screens");
ok(/pathname: "\/cases", params: \{ section/.test(read("src/lib/pushNotifications.ts")) && /pathname: "\/notifications", params: \{ tab: "nearby" \}/.test(read("src/lib/pushNotifications.ts")), "push notices open the right screen");

// Mine saker without register buttons.
const cases = read("app/my-reports.tsx");
ok(/body=\{t\("cases\.empty\.activeBodyHome"\)\}/.test(cases) && !/dashboard\.lostCta/.test(cases), "Mine saker points to Forside");
for (const lang of ["no", "en"]) ok(read(`src/i18n/locales/${lang}.ts`).includes(`"cases.empty.activeBodyHome":`), `hint in ${lang}`);
ok(/"tabs\.home": "Forside"/.test(read("src/i18n/locales/no.ts")), "Forside in Norwegian");

// Forside.
const home = read("app/(tabs)/index.tsx");
ok(/logo: \{ width: 72, height: 72/.test(home) && /fontSize: 32 \}/.test(home), "logo 72, name 32");

// Signed out on a tab: the sign-in page, not a failed request.
const gate = read("src/ui/AccountRequired.tsx");
ok(/if \(isGuest \|\| !user\) return <AccountRequiredView \/>;/.test(gate) && /if \(!initialized\) return null;/.test(gate), "signed out sees the sign-in page");
ok(/AUTH_REQUIRED: "errors\.authBody"/.test(read("src/lib/userError.ts")), "AUTH_REQUIRED reads as log in");

// Invitations sent from Supabase end in "choose a password" in the app.
for (const lang of ["no", "en"]) ok(/type=invite/.test(read(`server/legal/confirmed.${lang}.html`)), `invite handed to the app (${lang})`);
const cb = read("app/(auth)/auth-callback.tsx");
ok(/url\.slice\(idx \+ 1\)\.split\("#"\)\[0\]/.test(cb) && /hash\.type === "invite"/.test(cb), "app opens choose-password after an invite");

console.log(`OK: T1.9BZ ${n} checks`);
