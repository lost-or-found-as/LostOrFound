// scripts/test-t1-9dj.js
// T1.9DJ: more easter eggs: search tips, four hidden badges, more logo dates and paw confetti.
//   node .\scripts\test-t1-9dj.js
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

const egg = read("src/lib/easterEggs.ts");
for (const k of ["valentine", "april", "national"]) ok(new RegExp(`${k}: \\{ icon:`).test(egg), `logo look ${k}`);
ok(/m === 4 && d === 17 && language === "no"/.test(egg), "17 May only in Norwegian");
ok(/m === 1 && d === 14/.test(egg) && /m === 3 && d === 1\)/.test(egg), "14 Feb and 1 Apr");
for (const k of ["glasses", "phone", "remote", "wallet"]) ok(egg.includes(`"register.egg.${k}"`), `search tip ${k}`);
ok(/if \(keysNudge\(q\)\) return \{ key: "register.egg.keys"/.test(egg), "keys tip first, as before");
for (const b of ["MITTEN_HUNTER", "TIME_TRAVELER", "QUICK_RETURN", "SANTA"]) ok(new RegExp(`"${b}",`).test(egg) && new RegExp(`${b}: "`).test(egg), `badge ${b} listed with icon`);

const hb = require(path.join(root, "server/lib/helperBonus.js"));
const ret = (created_at, sub, extra = {}) => ({ created_at, report: { category: "CLOTHING", subcategory_key: sub, ...extra.report }, lostOccurredAt: extra.lost || null });
eq(hb.hiddenBadges([ret("2026-11-22T12:00:00Z", "GLOVES")]), ["MITTEN_HUNTER"], "gloves");
eq(hb.hiddenBadges([ret("2026-11-22T12:00:00Z", "RING", { lost: "2022-12-10T12:00:00Z" })]), ["TIME_TRAVELER"], "lost four years ago");
eq(hb.hiddenBadges([ret("2026-11-22T12:00:00Z", "RING", { lost: "2026-06-10T12:00:00Z" })]), [], "half a year is not enough");
eq(hb.hiddenBadges([ret("2026-11-22T12:40:00Z", "RING", { report: { created_at: "2026-11-22T12:00:00Z" } })]), ["QUICK_RETURN"], "40 minutes");
eq(hb.hiddenBadges([ret("2026-11-22T14:00:00Z", "RING", { report: { created_at: "2026-11-22T12:00:00Z" } })]), [], "two hours is not quick");
eq(hb.hiddenBadges([ret("2026-12-24T15:00:00Z", "RING")]), ["SANTA"], "Christmas Eve");
eq(hb.hiddenBadges([ret("2026-12-24T23:30:00Z", "RING")]), ["NIGHT_WATCH"], "23:30 UTC is 00:30 on 25 December in Oslo: night, not Santa");
const hbs = read("server/lib/helperBonus.js");
ok(/select\("id,type,category,subcategory_key,created_at,occurred_at"\)/.test(hbs) && /in\("status", \["CONFIRMED", "PAID"\]\)/.test(hbs), "lost date looked up through the confirmed match");

ok(/searchNudge\(query\)/.test(read("app/(report)/register.tsx")), "register uses the tips");
const home = read("app/(tabs)/index.tsx");
ok(/seasonFor\(new Date\(\), language\)/.test(home) && /EGG_LOOK\[egg\]/.test(home), "home uses the looks");
ok(/variant === "paws"/.test(read("src/ui/Confetti.tsx")), "paw confetti");
const det = read("app/report-details/[id].tsx");
// T1.9FE: now SolvedCelebration (every solved case; paws for an animal, same key).
const cele = read("src/ui/SolvedCelebration.tsx");
ok(/<SolvedCelebration caseId=\{solved \? String\(r\.id\) : null\} animal=\{animal\} \/>/.test(det) && /pawConfettiKey\(caseId\)/.test(cele) && /variant=\{animal \? "paws" : "pieces"\}/.test(cele), "paws once per solved animal case");

const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
const keys = ["register.egg.glasses", "register.egg.phone", "register.egg.remote", "register.egg.wallet", "home.egg.valentine", "home.egg.april", "home.egg.national"];
for (const b of ["MITTEN_HUNTER", "TIME_TRAVELER", "QUICK_RETURN", "SANTA"]) keys.push(`bonus.badge.${b}`, `bonus.badgeHow.${b}`);
for (const k of keys) ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `locale ${k}`);

console.log(`OK: T1.9DJ easter eggs ${n} checks`);
