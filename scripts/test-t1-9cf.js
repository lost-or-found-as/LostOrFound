// T1.9CF: back button on Mine saker / Meldinger when opened from Profile; info texts up to date.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error("FAIL " + msg); } };

const profile = read("app/(tabs)/profile.tsx");
ok(/pathname: "\/cases", params: \{ from: "profile" \}/.test(profile), "Profile opens Mine saker with from=profile");
ok(/pathname: "\/inbox", params: \{ from: "profile" \}/.test(profile), "Profile opens Meldinger with from=profile");
for (const f of ["app/(tabs)/cases.tsx", "app/(tabs)/inbox.tsx"]) ok(/<InTab onBack=\{onBack\}>/.test(read(f)) && /useBackToProfile\(\)/.test(read(f)), f + " passes the way back");
const hook = read("src/lib/useBackToProfile.ts");
ok(/hardwareBackPress/.test(hook) && /setParams\(\{ from: undefined \}/.test(hook), "Android back and the mark is cleared");
ok(/const back = inTab \? tabBack : onBack/.test(read("src/ui/kit/ScreenHeader.tsx")), "header shows the tab's way back");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
ok(!/Begge må bekrefte at den er løst/.test(no) && !/Both sides must confirm that it is resolved/.test(en), "owner closes alone (T1.9CC)");
ok(/Synlig i nærheten:/.test(no) && /Visible nearby:/.test(en), "purchases mention Synlig i nærheten");
ok(/Google Play/.test(no) && /Google Play/.test(en), "receipts mention Google Play");
ok(/filtrere på kategori/.test(no) && /filter by category/.test(en), "notifications info mentions filters");
ok(/Varsler i nærheten/.test(no) && /Alerts nearby»: cases/.test(en), "messages info mentions nearby");

if (failed) { console.error(failed + " check(s) failed"); process.exit(1); }
console.log("test-t1-9cf: ok");
