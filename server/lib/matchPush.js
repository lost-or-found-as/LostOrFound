"use strict";
// T1.9CG: push for new possible matches. The database writes the NEW_MATCH notice (one per lost
// case, with the number of matches) but sends no push. Every 5 minutes this job sends one push per
// case for notices that are new or have grown since the last push: at most one per case per
// 3 hours, not at night (the push waits for the morning), within the daily cap and the switch.
// Notices older than 48 hours are left in the app.
const { SUPPORTED_LANGUAGES } = require("./languages");
const { message } = require("./messages");
const { reportItemText } = require("./reportItemText");
const policy = require("./pushPolicy");

const EVERY_MS = 5 * 60 * 1000;
const MAX_AGE_MS = 48 * 3600 * 1000;
const BATCH = 200;

/** Notices that should get a push now (pure: rows in, rows out). */
function duePushes(rows, now = Date.now()) {
  return (rows || []).filter((n) => {
    if (n.read_at) return false;
    const created = Date.parse(n.created_at);
    if (!Number.isFinite(created) || now - created > MAX_AGE_MS) return false;
    if (n.push_skipped === "SWITCHED_OFF" && !n.push_sent_at) return false;
    const sent = n.push_sent_at ? Date.parse(n.push_sent_at) : null;
    if (sent && sent >= created) return false; // nothing new since the last push
    return policy.matchPushDue(n.push_sent_at, now);
  });
}

/** Title and body in every language: "2 nye mulige treff på Svart lommebok". */
function matchTexts(count, report) {
  const n = Math.max(1, Number(count) || 1);
  const titles = {};
  const bodies = {};
  for (const l of SUPPORTED_LANGUAGES) {
    const item = reportItemText(report, l) || message(l, "push.newMatch.itemFallback");
    titles[l] = message(l, "push.newMatch.title");
    bodies[l] = message(l, n > 1 ? "push.newMatch.bodyMany" : "push.newMatch.body", { count: n, item });
  }
  return { titles, bodies };
}

async function runMatchPush({ supa, deliverPush, now = Date.now(), log = console }) {
  const since = new Date(now - MAX_AGE_MS).toISOString();
  const q = await supa
    .from("notifications")
    .select("id,user_id,entity_id,agg_count,created_at,read_at,push_sent_at,push_skipped")
    .eq("type", "NEW_MATCH")
    .eq("entity_type", "report")
    .is("read_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(BATCH);
  if (q.error) {
    // Before the T1.9CG migration the push columns are missing: nothing to do yet.
    if (!/push_sent_at|push_skipped/.test(String(q.error.message || ""))) log.warn?.("[match-push] load failed", q.error.message);
    return { checked: 0, sent: 0 };
  }
  const due = duePushes(q.data, now);
  let sent = 0;
  for (const n of due) {
    try {
      const r = await supa.from("reports").select("category,subcategory_key,subcategory_custom,color,brand,status").eq("id", n.entity_id).maybeSingle();
      if (r.error || !r.data) continue;
      const { titles, bodies } = matchTexts(n.agg_count, r.data);
      const out = await deliverPush({
        userId: n.user_id,
        type: "NEW_MATCH",
        entityType: "report",
        entityId: n.entity_id,
        notificationId: n.id,
        titles,
        bodies,
        data: { reportId: n.entity_id },
      });
      if (out?.push) sent += 1;
    } catch (e) {
      log.warn?.("[match-push] send failed", e?.message ?? e);
    }
  }
  if (due.length) log.log?.(`[match-push] checked=${(q.data || []).length} due=${due.length} sent=${sent}`);
  return { checked: (q.data || []).length, due: due.length, sent };
}

function scheduleMatchPush({ supa, deliverPush, log = console, everyMs = EVERY_MS } = {}) {
  const run = () => runMatchPush({ supa, deliverPush, log }).catch((e) => log.warn?.("[match-push] run failed", e?.message ?? e));
  const first = setTimeout(run, 60 * 1000);
  const t = setInterval(run, everyMs);
  first.unref?.();
  t.unref?.();
  return t;
}

module.exports = { duePushes, matchTexts, runMatchPush, scheduleMatchPush, MAX_AGE_MS };
