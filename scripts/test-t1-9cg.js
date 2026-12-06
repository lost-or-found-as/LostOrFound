// scripts/test-t1-9cg.js
// T1.9CG: push rules (approved 06.12.2026): match push every 3 hours per case, chat spacing,
// 20 a day, 5 per 10 minutes, quiet hours 22–07 local time, three switches, flood guard and
// failure alarm, dead phones switched off, area alerts follow the switch and quiet hours.
//   node .\scripts\test-t1-9cg.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || "test";
// CI installs no server packages: the database client is replaced by an empty stand-in, so
// modules that load it can still be checked for their pure parts.
const supaPath = path.join(root, "server/supabaseClient.js");
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: { supaAdmin: {} } };

const P = require(path.join(root, "server/lib/pushPolicy.js"));
eq(P.RULES.dailyCap, 20, "20 a day");
eq(P.RULES.chatGapMinutes, 15, "chat 15 minutes");
eq(P.RULES.matchGapHours, 3, "match 3 hours");
eq([P.RULES.quietStart, P.RULES.quietEnd], [22, 7], "quiet 22–07");

// Oslo is UTC+1 in December.
const noonOslo = Date.parse("2026-12-07T11:00:00Z");
const nightOslo = Date.parse("2026-12-07T22:30:00Z"); // 23:30 in Oslo
const earlyOslo = Date.parse("2026-12-07T05:30:00Z"); // 06:30 in Oslo
ok(!P.isQuietHour(noonOslo, "Europe/Oslo"), "noon is not quiet");
ok(P.isQuietHour(nightOslo, "Europe/Oslo"), "23:30 is quiet");
ok(P.isQuietHour(earlyOslo, "Europe/Oslo"), "06:30 is quiet");
ok(!P.isQuietHour(nightOslo, "America/New_York"), "17:30 in New York is not quiet");
ok(P.isQuietHour(nightOslo, "Not/AZone"), "bad zone falls back to Oslo");
eq(P.validTimeZone("Europe/Oslo"), "Europe/Oslo", "zone kept");
eq(P.validTimeZone("x; drop"), null, "odd zone dropped");

const d = (x) => P.decidePush({ now: noonOslo, timeZone: "Europe/Oslo", ...x });
eq(d({ type: "NEW_MATCH" }).send, true, "match by day");
eq(P.decidePush({ type: "NEW_MATCH", now: nightOslo, timeZone: "Europe/Oslo" }).reason, "QUIET_HOURS", "match waits at night");
eq(P.decidePush({ type: "NEW_MESSAGE", now: nightOslo, timeZone: "Europe/Oslo" }).send, true, "chat comes at night");
eq(P.decidePush({ type: "TAG_MESSAGE", now: nightOslo, timeZone: "Europe/Oslo" }).send, true, "QR tag comes at night");
eq(P.decidePush({ type: "AREA_ALERT_OBSERVATION", now: nightOslo }).send, true, "observation on your case comes at night");
eq(P.decidePush({ type: "AREA_ALERT", now: nightOslo, timeZone: "Europe/Oslo" }).reason, "QUIET_HOURS", "area alert not at night");
eq(d({ type: "NEW_MATCH", sentLastDay: 20 }).reason, "DAILY_CAP", "daily cap");
eq(d({ type: "MATCH_CONFIRMED", sentLastDay: 50 }).send, true, "confirmed match past the cap");
eq(d({ type: "NEW_MESSAGE", sentLastBurst: 5 }).reason, "BURST", "5 per 10 minutes");
eq(d({ type: "NEW_MESSAGE", chatPushedUnreadAt: noonOslo - 5 * 60 * 1000 }).reason, "CHAT_RECENT", "chat within 15 minutes");
eq(d({ type: "NEW_MESSAGE", chatPushedUnreadAt: noonOslo - 16 * 60 * 1000 }).send, true, "chat after 15 minutes");
eq(d({ type: "NEW_MATCH", prefs: { matches: false } }).reason, "SWITCHED_OFF", "switch: matches");
eq(d({ type: "AREA_ALERT", prefs: { nearby: false } }).reason, "SWITCHED_OFF", "switch: nearby");
eq(d({ type: "THANKS_RECEIVED", prefs: { bonus: false } }).reason, "SWITCHED_OFF", "switch: bonus and tips");
eq(d({ type: "IMAGE_HELD", prefs: { matches: false, nearby: false, bonus: false } }).send, true, "account notices cannot be switched off");
eq(d({ type: "NEW_MATCH", floodPaused: true }).reason, "FLOOD_GUARD", "flood guard holds what can wait");
eq(d({ type: "RESOLUTION_CONFIRMED", floodPaused: true }).send, true, "closing a case still comes");

// Match push spacing.
ok(P.matchPushDue(null, noonOslo), "first match push is due");
ok(!P.matchPushDue(new Date(noonOslo - 2 * 3600 * 1000).toISOString(), noonOslo), "not again within 3 hours");
ok(P.matchPushDue(new Date(noonOslo - 3 * 3600 * 1000).toISOString(), noonOslo), "again after 3 hours");

// Flood guard and failure alarm.
const alarms = [];
P.setAlarmHandler((code, details) => alarms.push({ code, details }));
P.resetGuards();
P.noteSent(300, noonOslo);
ok(!P.floodPaused(noonOslo), "300 is fine");
P.noteSent(250, noonOslo + 60 * 1000);
ok(P.floodPaused(noonOslo + 61 * 1000), "550 in 5 minutes trips the guard");
P.noteSent(100, noonOslo + 2 * 60 * 1000);
eq(alarms.filter((a) => a.code === "PUSH_FLOOD_GUARD").length, 1, "one alarm per trip");
ok(!P.floodPaused(noonOslo + 20 * 60 * 1000), "paused for 15 minutes only");
P.noteTickets(15, 1, noonOslo);
eq(alarms.filter((a) => a.code === "PUSH_FAILURE_RATE").length, 0, "few failures: no alarm");
P.noteTickets(2, 8, noonOslo + 1000);
eq(alarms.filter((a) => a.code === "PUSH_FAILURE_RATE").length, 1, "over 20 % failed: alarm");
P.noteTickets(0, 10, noonOslo + 2000);
eq(alarms.filter((a) => a.code === "PUSH_FAILURE_RATE").length, 1, "one failure alarm per hour");
P.setAlarmHandler(null);
P.resetGuards();
const mail = P.alarmEmailRequest("PUSH_FLOOD_GUARD", { sentInWindow: 600, minutes: 5, pauseMinutes: 15 }, { RESEND_API_KEY: "k", ADMIN_ALERT_EMAIL: "a@b.c", ADMIN_ALERT_FROM: "f@b.c" });
ok(mail && /600/.test(JSON.parse(mail.init.body).text), "alarm e-mail names the count");
eq(P.alarmEmailRequest("PUSH_FLOOD_GUARD", {}, {}), null, "no e-mail without settings");

// Match push job.
const M = require(path.join(root, "server/lib/matchPush.js"));
const iso = (msAgo) => new Date(noonOslo - msAgo).toISOString();
const rows = [
  { id: "new", created_at: iso(60 * 1000), push_sent_at: null },
  { id: "grown", created_at: iso(60 * 1000), push_sent_at: iso(4 * 3600 * 1000) },
  { id: "grownSoon", created_at: iso(60 * 1000), push_sent_at: iso(3600 * 1000) },
  { id: "unchanged", created_at: iso(5 * 3600 * 1000), push_sent_at: iso(4 * 3600 * 1000) },
  { id: "old", created_at: iso(49 * 3600 * 1000), push_sent_at: null },
  { id: "read", created_at: iso(60 * 1000), push_sent_at: null, read_at: iso(1000) },
  { id: "off", created_at: iso(60 * 1000), push_sent_at: null, push_skipped: "SWITCHED_OFF" },
  { id: "night", created_at: iso(8 * 3600 * 1000), push_sent_at: null, push_skipped: "QUIET_HOURS" },
];
eq(M.duePushes(rows, noonOslo).map((r) => r.id), ["new", "grown", "night"], "due: new, grown after 3 h, held at night");
const t = M.matchTexts(2, { category: "WALLET", subcategory_key: "WALLET", color: "black" });
ok(/^2 mulige treff på /.test(t.bodies.no) && /lommebok/i.test(t.bodies.no), "Norwegian text with count and item");
ok(/^2 possible matches for /.test(t.bodies.en), "English text");
ok(/ligner på saken din|ligner på/.test(M.matchTexts(1, null).bodies.no), "one match, no item");

// Area alerts follow the switch and quiet hours.
const G = require(path.join(root, "server/lib/geoAlertDispatch.js"));
const cands = [
  { recipient_user_id: "u1", installation_id: "i1" },
  { recipient_user_id: "u2", installation_id: "i2" },
  { recipient_user_id: "u3", installation_id: "i3" },
];
const split = G.splitByPushRules(cands, {
  now: noonOslo,
  prefsByUser: new Map([["u2", { nearby: false }]]),
  zoneByInstallation: new Map([["i3", "Asia/Tokyo"]]), // 20:00 Tokyo = not quiet; change below
});
eq(split.send.map((c) => c.installation_id), ["i1", "i3"], "switched-off person skipped");
const splitNight = G.splitByPushRules(cands, { now: nightOslo, zoneByInstallation: new Map([["i3", "America/New_York"]]) });
eq(splitNight.send.map((c) => c.installation_id), ["i3"], "night in Oslo skipped, daytime in New York sent");

// Wiring.
const un = read("server/lib/userNotify.js");
ok(/policy\.checkPush\(/.test(un) && /push_skipped: decision\.reason/.test(un), "every push passes the rules");
ok(/DeviceNotRegistered/.test(un) && /active: false/.test(un), "dead phones switched off");
ok(/push\.newMessages\.body/.test(un), "several chat messages in one push");
ok(/policy\.noteSent\(okCount\)/.test(un) && /policy\.noteTickets\(/.test(un), "flood guard and failure alarm fed");
const idx = read("server/index.js");
ok(/scheduleMatchPush\(/.test(idx), "match push job scheduled");
const pr = read("server/routes/push.js");
ok(/router\.get\("\/preferences"/.test(pr) && /router\.put\("\/preferences"/.test(pr), "preferences API");
ok(/zoneField\(body\.timeZone\)/.test(pr) && /zoneField\(req\.body\?\.timeZone\)/.test(pr), "time zone stored");
ok(/captureAlarm/.test(read("server/lib/sentry.js")), "Sentry alarm");
const mig = read("supabase/migrations/20261206100000_t1_9cg_push_rules.sql");
ok(/push_sent_at/.test(mig) && /push_preferences/.test(mig) && /time_zone/.test(mig), "migration");
ok(/set push_sent_at = created_at/.test(mig), "no push burst for old match notices");
ok(/revoke all on table public\.push_preferences from anon, authenticated/.test(mig), "server-only table");
for (const l of ["no", "en", "de"]) {
  const loc = JSON.parse(read(`server/locales/${l}.json`));
  for (const k of ["push.newMatch.title", "push.newMatch.body", "push.newMatch.bodyMany", "push.newMatch.itemFallback", "push.newMessages.body", "email.pushFlood.subject", "email.pushFailures.subject"])
    ok(typeof loc[k] === "string" && loc[k].length, `${l}: ${k}`);
}

const app = read("src/lib/pushNotifications.ts");
ok(/getCalendars\(\)/.test(app) && (app.match(/timeZone: phoneTimeZone\(\)/g) || []).length === 2, "app sends its time zone");

// App: contrast, intro, ask after the first case, switches.
const theme = read("src/ui/theme.ts");
ok(/muted: "#5E6B7F"/.test(theme) && /fieldBorder: "#868FA0"/.test(theme), "contrast colours");
ok(/borderColor: theme\.colors\.fieldBorder/.test(read("src/ui/components/AppInput.tsx")), "inputs use the field border");
const intro = read("app/intro.tsx");
ok(/intro\.notify\.title/.test(intro) && (intro.match(/title: "intro\./g) || []).length === 4, "intro has four pages");
const ask = read("src/lib/pushAsk.ts");
ok(/MAX_ASKS = 2/.test(ask) && /permission === "undetermined"/.test(ask), "asks at most twice, never when blocked or on");
ok(/<PushAskSheet ready=\{justCreated && !createdOpen/.test(read("app/report-details/[id].tsx")), "asked after the confirmation");
ok(/useIsFocused/.test(read("src/ui/PushAskSheet.tsx")), "only while the screen is in front");
const ps = read("app/push-settings.tsx");
ok(/SWITCHES/.test(ps) && /savePushPreference\(/.test(ps) && /setPrefs\(before\)/.test(ps), "three switches, undo on failure");
for (const l of ["no", "en"]) {
  const loc = read(`src/i18n/locales/${l}.ts`);
  for (const k of ["intro.notify.title", "pushAsk.title", "pushAsk.turnOn", "pushSettings.kind.matches.title", "pushSettings.kind.nearby.title", "pushSettings.kind.bonus.title", "pushSettings.kinds.night"])
    ok(loc.includes(`"${k}"`), `${l}: ${k}`);
}

console.log(`test-t1-9cg: ${n} checks passed`);
