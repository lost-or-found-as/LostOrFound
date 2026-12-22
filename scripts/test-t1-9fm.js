// scripts/test-t1-9fm.js
// T1.9FM: organizations never collect helper bonus, and their members get one e-mail per
// conversation when an owner writes in the shared inbox (until someone has read it).
//   node .\scripts\test-t1-9fm.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const bonus = read("server/lib/helperBonus.js");
ok(/from\("organizations"\)\.select\("id"\)\.eq\("account_user_id", userId\)/.test(bonus) && /done\(false, 0, "ORGANIZATION"\)/.test(bonus), "no bonus for an organization");

const sql = read("supabase/migrations/20261222100000_t1_9fm_org_inbox_email.sql");
ok(/add column if not exists last_notified_at/.test(sql) && /last_read_at drop not null/.test(sql), "notified and read marks");
ok(/add column if not exists email_notify boolean not null default true/.test(sql), "members can be left out");

const matches = read("server/routes/matches.js");
ok(/notifyOrgOfMessage\(\{ recipientUserId: other, matchId: m\.id \}\)/.test(matches), "owner's message tells the organization");

const lib = read("server/lib/orgNotify.js");
ok(/eq\("email_notify", true\)/.test(lib), "only members who want it");
ok(!/body: x\.body|\.body\b.*message\(/.test(lib.replace(/body: JSON\.stringify/g, "")), "message text not in the e-mail");
const emailDue = new Function(`${lib.slice(lib.indexOf("function emailDue"), lib.indexOf("/** The Resend request"))}; return emailDue;`)();
ok(emailDue(null) === true, "first message: e-mail");
ok(emailDue({ last_notified_at: "2026-12-22T10:00:00Z", last_read_at: null }) === false, "told, not read: no new e-mail");
ok(emailDue({ last_notified_at: "2026-12-22T10:00:00Z", last_read_at: "2026-12-22T09:00:00Z" }) === false, "read before the e-mail: no new e-mail");
ok(emailDue({ last_notified_at: "2026-12-22T10:00:00Z", last_read_at: "2026-12-22T10:30:00Z" }) === true, "read since: next message e-mails again");

for (const lang of ["no", "en"]) {
  const loc = JSON.parse(read(`server/locales/${lang}.json`));
  for (const k of ["email.orgInbox.subject", "email.orgInbox.body", "email.orgInbox.item"]) ok(typeof loc[k] === "string" && loc[k].length > 0, `${lang} ${k}`);
  ok(/\{\{link\}\}/.test(loc["email.orgInbox.body"]), `${lang} link in e-mail`);
}

console.log(`OK: T1.9FM ${n} checks`);
