"use strict";
// T1.9FM: tells an organization's members by e-mail that an owner wrote in the shared inbox.
// The organization's account has no phone, so push never reaches anyone. One e-mail per
// conversation until a member has read it; the e-mail names the item, never the message text.
// Needs ORG_PORTAL_ENABLED=true, RESEND_API_KEY and ADMIN_ALERT_FROM (or ORG_NOTIFY_FROM).
const { supaAdmin } = require("../supabaseClient");
const { message } = require("./messages");

const enabled = (env) => String(env.ORG_PORTAL_ENABLED || "").toLowerCase() === "true";
const portalUrl = (env) => String(env.ORG_PORTAL_URL || "https://api.lostorfound.app/portal").replace(/\/+$/, "");

/** Whether a new e-mail is due: none sent yet, or the last one has been read since. */
function emailDue(row) {
  if (!row?.last_notified_at) return true;
  if (!row.last_read_at) return false;
  return Date.parse(row.last_read_at) >= Date.parse(row.last_notified_at);
}

/** The Resend request for one member, or null when e-mail is not configured. */
function orgEmailRequest({ to, orgName, itemTitle, link }, env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const from = String(env.ORG_NOTIFY_FROM || env.ADMIN_ALERT_FROM || "").trim();
  if (!apiKey || !from || !to) return null;
  const params = { org: orgName, item: itemTitle || message("no", "email.orgInbox.item"), link };
  return {
    url: "https://api.resend.com/emails",
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: message("no", "email.orgInbox.subject", params), text: message("no", "email.orgInbox.body", params) }),
    },
  };
}

async function notifyOrgOfMessage({ recipientUserId, matchId }, env = process.env) {
  try {
    if (!enabled(env) || !recipientUserId || !matchId) return { sent: 0, reason: "OFF" };
    const o = await supaAdmin.from("organizations").select("id,name,status").eq("account_user_id", recipientUserId).maybeSingle();
    if (o.error) throw o.error;
    const org = o.data;
    if (!org || org.status !== "ACTIVE") return { sent: 0, reason: "NOT_ORG" };
    const r = await supaAdmin.from("organization_inbox_reads").select("last_read_at,last_notified_at").eq("organization_id", org.id).eq("match_id", matchId).maybeSingle();
    if (r.error) throw r.error;
    if (!emailDue(r.data)) return { sent: 0, reason: "ALREADY_TOLD" };
    const now = new Date().toISOString();
    const up = r.data
      ? await supaAdmin.from("organization_inbox_reads").update({ last_notified_at: now }).eq("organization_id", org.id).eq("match_id", matchId)
      : await supaAdmin.from("organization_inbox_reads").insert({ organization_id: org.id, match_id: matchId, last_notified_at: now, last_read_at: null });
    if (up.error) throw up.error;
    const [mem, match] = await Promise.all([
      supaAdmin.from("organization_members").select("user_id").eq("organization_id", org.id).eq("email_notify", true),
      supaAdmin.from("matches").select("found:found_id(title)").eq("id", matchId).maybeSingle(),
    ]);
    if (mem.error) throw mem.error;
    const link = `${portalUrl(env)}/#/org/${org.id}/inbox/${matchId}`;
    let sent = 0;
    for (const m of mem.data || []) {
      const { data } = await supaAdmin.auth.admin.getUserById(m.user_id).catch(() => ({ data: null }));
      const req = orgEmailRequest({ to: data?.user?.email, orgName: org.name, itemTitle: match.data?.found?.title, link }, env);
      if (!req) continue;
      try {
        const res = await fetch(req.url, req.init);
        if (res.ok) sent++;
        else console.warn("[org-notify] e-mail failed", res.status);
      } catch (e) {
        console.warn("[org-notify] e-mail failed", e?.message || e);
      }
    }
    return { sent };
  } catch (e) {
    console.warn("[org-notify] failed", e?.message || e);
    return { sent: 0, reason: "ERROR" };
  }
}

module.exports = { notifyOrgOfMessage, orgEmailRequest, emailDue };
