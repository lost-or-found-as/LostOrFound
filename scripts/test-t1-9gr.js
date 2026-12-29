// scripts/test-t1-9gr.js
// T1.9GR: the weekly status in the notification list follows the app's language (it was stored in
// the phone's language), and «sett 1 gang» instead of «1 ganger».
//   node .\scripts\test-t1-9gr.js
"use strict";
const assert = require("assert");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const { localizedStored } = require("../server/lib/messages");
const cs = require("../server/lib/caseStats");
const now = Date.parse("2026-12-27T18:00:00Z");
const stats = (views, links, nearby, tv = 0) => ({ views, linkOpens: links, nearby, total: { views: tv, linkOpens: 0, nearby: 0 } });
const report = { category: "BAGS", subcategory_key: "WALLET", color: "black" };

const one = cs.weeklyTexts("WEEK", stats(1, 0, 0), report, now);
ok(one.bodies.no.includes("sett 1 gang denne") && !one.bodies.no.includes("ganger"), "no: 1 gang");
ok(one.bodies.en.includes("seen once"), "en: once");
ok(one.bodies.sv.includes("1 gång den"), "sv: 1 gång");
ok(one.bodies.__key === "push.weeklyStatus.bodyOne", "key for one");
const many = cs.weeklyTexts("WEEK", stats(3, 1, 0), report, now);
ok(many.bodies.__key === "push.weeklyStatus.body" && many.bodies.no.includes("4 ganger"), "many");
ok(many.titles.__key === "push.weeklyStatus.title" && many.titles.__params.__byLang.en.item !== many.titles.__params.__byLang.no.item, "item per language");
ok(!Object.keys(many.titles).includes("__key"), "keys not enumerable (push still gets plain texts)");

// The list re-writes a stored notice in the app's language.
const t = many.titles;
ok(localizedStored("en", t.__key, t.__params, "stored") === t.en, "en from key");
ok(localizedStored("no", t.__key, t.__params, "stored") === t.no, "no from key");
ok(localizedStored("de", many.bodies.__key, many.bodies.__params, "stored") === many.bodies.de, "de body");
ok(localizedStored("en", "push.weeklyStatus.title", { item: "Wallet" }, "x") === "Weekly status: Wallet", "plain values still work");
ok(localizedStored("en", null, null, "stored") === "stored", "no key: stored text");

const exp = cs.weeklyTexts("EXPIRING", stats(0, 0, 0, 1), { visible_until: "2026-12-30T12:00:00Z" }, now);
ok(exp.bodies.__key === "push.weeklyStatus.expiringBodyOne" && exp.titles.__params.__byLang.no.days === 3, "expiring");
console.log(`T1.9GR OK (${n} checks)`);
