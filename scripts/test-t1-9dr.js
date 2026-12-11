// scripts/test-t1-9dr.js
// T1.9DR: the finder's reward in every country, in the owner's own currency (never converted);
// weekly status at Sunday 18:00 in the owner's own time zone (see test-t1-9dl).
//   node .\scripts\test-t1-9dr.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || "test";

const mig = read("supabase/migrations/20261211120000_t1_9dr_reward_currency.sql");
ok(/add column if not exists reward_currency text/.test(mig), "column");
ok(/check \(reward_currency is null or reward_currency ~ '\^\[A-Z\]\{3\}\$'\)/.test(mig), "ISO code only");
ok(/set reward_currency = 'NOK'\s+where reward_currency is null and coalesce\(reward_ore, 0\) > 0/.test(mig), "old rewards were kroner");

const rc = require(path.join(root, "server/lib/rewardCurrency.js"));
eq(rc.normalizeRewardCurrency("sek"), "SEK", "upper case");
eq(rc.normalizeRewardCurrency("kr"), null, "not a code");
eq(rc.keepRewardCurrency({ reward_ore: 50000, reward_currency: "NOK" }, { reward_ore: 60000, reward_currency: "SEK" }), { reward_ore: 60000 }, "a set reward keeps its currency");
eq(rc.keepRewardCurrency({ reward_ore: 0, reward_currency: null }, { reward_ore: 2000, reward_currency: "EUR" }), { reward_ore: 2000, reward_currency: "EUR" }, "a new reward takes the currency");

const rr = read("server/routes/reports.js");
ok(/reward_currency = null,/.test(rr) && /normalizeRewardCurrency\(reward_currency\) \|\| "NOK"/.test(rr), "stored on create");
ok(/if \("reward_currency" in input\) patch\.reward_currency = normalizeRewardCurrency\(input\.reward_currency\)/.test(rr), "edit");
ok(/patch = keepRewardCurrency\(existing, patch\)/.test(rr), "kept once set");
ok((read("server/routes/matches.js").match(/reward_ore, reward_currency,/g) || []).length === 2, "matches carry the currency");

const lib = read("src/lib/rewardCurrency.ts");
ok(/Localization\.getLocales\(\)\[0\]\?\.currencyCode/.test(lib) && /require\("expo-localization"\)/.test(lib), "phone's currency");
ok(/NOK: \[0, 200, 500\]/.test(lib) && /EUR: \[0, 20, 50\]/.test(lib) && /USD: \[0, 20, 50\]/.test(lib) && /DEFAULT_PRESETS = \[0, 20, 50\]/.test(lib), "natural quick choices");
ok(/LEGACY_REWARD_CURRENCY = "NOK"/.test(lib), "old rewards shown in kroner");
const reg = read("app/(report)/register.tsx");
ok(/const rewardEnabledForLocale = \(\) => true;/.test(reg), "reward in every country");
ok(/rewardPresets\(rewardCurrency\)/.test(reg) && /formatMoney\(amount, rewardCurrency, language, 0\)/.test(reg), "form uses the currency");
const form = read("src/lib/registerForm.ts");
ok(/reward_currency: normalizeCurrency\(draft\.rewardCurrency\) \|\| deviceRewardCurrency\(\)/.test(form), "sent with the case");
ok(/rewardCurrency: Number\(r\.reward_ore \|\| 0\) > 0 \? rewardCurrencyOf\(r\)/.test(form), "editing keeps it");
for (const f of ["app/report-details/[id].tsx", "app/chat/[matchId].tsx", "app/matches/[matchId].tsx"])
  ok(/rewardCurrencyOf\(/.test(read(f)), `${f} shows the case's currency`);

console.log(`OK: T1.9DR reward currency ${n} checks`);
