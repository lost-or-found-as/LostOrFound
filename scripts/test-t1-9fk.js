// scripts/test-t1-9fk.js
// T1.9FK: the business portal's shared inbox. Members read the app's own chats on the
// organization's found items, answer as the organization (who wrote is kept for the portal only),
// arrange pickup, check ownership with a question and hand over with the owner's code.
//   node .\scripts\test-t1-9fk.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const sql = read("supabase/migrations/20261221090000_t1_9fk_organization_inbox.sql");
ok(/create table if not exists public\.organization_message_authors/.test(sql) && /on delete cascade/.test(sql), "who wrote, removed with the message");
ok(/create table if not exists public\.organization_inbox_reads/.test(sql) && /primary key \(organization_id, match_id\)/.test(sql), "one read mark per conversation");
ok(/enable row level security/.test(sql) && /revoke all on public\.organization_message_authors, public\.organization_inbox_reads from anon, authenticated/.test(sql), "server only");

const org = read("server/routes/org.js");
ok(/router\.get\("\/:orgId\/inbox", requireUser, orgs\.requireOrgMember\(\)/.test(org), "inbox for members");
ok(/router\.get\("\/:orgId\/inbox\/:matchId", requireUser, orgs\.requireOrgMember\(\)/.test(org), "conversation for members");
const allowBlock = org.slice(org.indexOf("const ACT_ALLOWED"), org.indexOf("const actAllowed"));
ok(/\^\/matches\/\$\{UUID\}\/messages\$/.test(allowBlock), "answer through the app's own route");
ok(/\^\/trust\/MATCH\/\$\{UUID\}\/handover\$/.test(allowBlock) && /\^\/trust\/MATCH\/\$\{UUID\}\/question\$/.test(allowBlock), "handover code and check question");
ok(/\^\/resolutions\/propose\$/.test(allowBlock), "ask the owner to confirm");
ok(!/DELETE/.test(allowBlock) && !/\/status\$/.test(allowBlock) && !/answer\$/.test(allowBlock), "no delete, no match status, never answers for the owner");
ok(/inbox\.recordAuthor\(orgId, body\.message\.id, memberUserId\)/.test(org), "who wrote is kept");

const lib = read("server/lib/orgInbox.js");
ok(/m\.data\.found\?\.user_id !== org\.account_user_id/.test(lib), "only the organization's own conversations");
ok(/CHAT_MATCH_STATUSES = \["CONFIRMED", "PAID"\]/.test(lib), "same chats as the app");
const { isUnread } = (() => {
  // Load without a Supabase client: only the pure helper is tested.
  const src = lib.slice(lib.indexOf("function isUnread"), lib.indexOf("async function orgReports"));
  return { isUnread: new Function(`${src}; return isUnread;`)() };
})();
ok(isUnread({ sender_id: "owner", created_at: "2026-12-21T10:00:00Z" }, "acct", null) === true, "owner's message, never read: unread");
ok(isUnread({ sender_id: "acct", created_at: "2026-12-21T10:00:00Z" }, "acct", null) === false, "own answer last: read");
ok(isUnread({ sender_id: "owner", created_at: "2026-12-21T10:00:00Z" }, "acct", "2026-12-21T10:05:00Z") === false, "read after it: read");
ok(isUnread({ sender_id: "owner", created_at: "2026-12-21T10:10:00Z" }, "acct", "2026-12-21T10:05:00Z") === true, "new after reading: unread");

const js = read("server/portal/portal.js");
ok(/inboxScreen\(m\[1\], m\[2\] \|\| null\)/.test(js), "inbox route");
ok(/\/as\/trust\/MATCH\/\$\{matchId\}\/handover/.test(js.replace(/`\/trust/g, "`/as/trust")) || /trust\/MATCH\/\$\{matchId\}\/handover/.test(js), "handover from the portal");
ok(/tRaw\("inbox\.pickupTemplate", \{ address: state\.thread\.address \}\)/.test(js), "pickup text with the address");
ok(/m\.author \? `\$\{org\} \(\$\{esc\(m\.author\)\}\)`/.test(js), "shows which member wrote");
ok(/esc\(m\.body\)/.test(js) && /esc\(i\.last\.body\)/.test(js), "message text escaped");
ok(/setInterval\(/.test(js) && /stopPoll\(\)/.test(js), "new messages without reload, stopped when leaving");

const no = JSON.parse(read("server/portal/locales/no.json"));
const en = JSON.parse(read("server/portal/locales/en.json"));
ok(Object.keys(no).sort().join() === Object.keys(en).sort().join(), "portal locale parity");
for (const k of (js.match(/t\("((?:inbox|error)\.[A-Za-z.]+)"/g) || []).map((x) => x.slice(3, -1))) ok(k in no, `locale key ${k}`);
for (const code of ["CODE_WRONG", "CODE_NOT_READY", "MESSAGE_RATE_LIMIT", "CHAT_CLOSED", "QUESTION_OPEN"]) ok(`error.${code}` in no, `error text ${code}`);

console.log(`OK: T1.9FK ${n} checks`);
