// T1.9CE: Vipps Login (identity only), shown only for Norway and only when the server allows it.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error("FAIL " + msg); } };

const lib = read("src/lib/socialSignIn.ts");
ok(lib.includes('"custom:vipps"'), "Vipps is the Supabase custom provider");
ok(/regionCode/.test(lib) && /region === "NO" \|\| language === "no"/.test(lib), "Vipps only for Norway");
ok(/\/auth\/providers/.test(lib) && /data\?\.vipps === true/.test(lib), "app asks the server before showing Vipps");
ok(/openAuthSessionAsync/.test(lib), "secure in-app browser");

const login = read("app/(auth)/login.tsx");
ok(/vippsOn && \(/.test(login) && /signInWithVipps\(\)/.test(login), "login shows the Vipps button only when on");

const route = read("server/routes/authPages.js");
ok(/router\.get\("\/providers"/.test(route) && /VIPPS_LOGIN_ENABLED/.test(route), "server switch");

// Payments must never go through Vipps (the app stays out of money between users).
const all = ["src/lib/socialSignIn.ts", "server/routes/authPages.js"].map(read).join("\n");
ok(!/epayment|ecom\/v2|recurring/i.test(all), "no Vipps payment APIs");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
ok(no.includes('"signin.vipps"') && en.includes('"signin.vipps"'), "no/en text");

if (failed) { console.error(failed + " check(s) failed"); process.exit(1); }
console.log("test-t1-9ce: ok");
