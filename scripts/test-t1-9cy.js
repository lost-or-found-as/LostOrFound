// scripts/test-t1-9cy.js
// T1.9CY: Meldinger shows only what is going on. Solved cases move to Mine saker → Historikk:
// own cases as before, other people's cases the user helped with in their own group.
//   node .\scripts\test-t1-9cy.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

const lib = requireTs(path.join(root, "src/lib/inbox.ts"), {
  "./config": { API_BASE_URL: "http://test" },
  "./supabase": { supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } },
  "./unread": { getLastSeenMap: async () => ({}) },
});
const item = (id, role, caseClosed, extra = {}) => ({ kind: "MATCH", id, reportId: "r", role, caseClosed, subject: null, last: null, at: extra.at || "2026-12-09T10:00:00Z", ...extra });
const items = [
  item("a", "OWNER", false),
  item("b", "OWNER", true),
  item("c", "FINDER", true, { at: "2026-12-01T10:00:00Z" }),
  item("d", "HELPER", true, { kind: "OBSERVATION", at: "2026-12-05T10:00:00Z" }),
  item("e", "FINDER", true, { unread: true }),
];
eq(lib.inboxVisible(items).map((i) => i.id), ["a", "e"], "Meldinger: active, and solved only while unread");
eq(lib.helpedSolved(items).map((i) => i.id), ["e", "d", "c"], "Historikk: others' solved cases, newest first");
eq(lib.inboxHref(item("x", "HELPER", true, { kind: "OBSERVATION", hasConversation: true })), "/observation-chat/x", "opens the chat");
eq(lib.inboxRoleKey(item("y", "FINDER", true)), "messages.role.matchFinder", "role line");

const msgs = read("app/messages.tsx");
ok(!/showSolved|solvedRow/.test(msgs), "no folded solved section");
const mine = read("app/my-reports.tsx");
ok(/helpedSolved\(items\)/.test(mine) && /cases\.history\.helped/.test(mine), "helped group under Historikk");
ok(/historyReports\.length \+ helped\.length/.test(mine), "tab count includes helped cases");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"]) {
  for (const k of ["cases.history.mine", "cases.history.helped", "cases.history.helpedHint"]) ok(read(f).includes(`"${k}":`), `${k} in ${f}`);
  ok(!read(f).includes('"messages.section.solved"'), `old key gone from ${f}`);
}
console.log(`T1.9CY OK (${n} checks)`);
