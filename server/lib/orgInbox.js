"use strict";
// T1.9FK: the business portal's shared inbox. Conversations are the app's own match chats on the
// organization's found items; the organization's account is the finder. Members read and answer
// them together; who wrote each answer is kept in organization_message_authors (portal only).
const { supaAdmin } = require("../supabaseClient");
const { loadThumbnailUrls } = require("./reportThumbnails");

const CHAT_MATCH_STATUSES = ["CONFIRMED", "PAID"];
const REPORT_FIELDS = "id,title,category,subcategory_key,color,brand,location_label,occurred_at,created_at,status,closed_at";
const MAX_MESSAGES = 500;

function preview(body) {
  const text = String(body || "").replace(/\s+/g, " ").trim();
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

/** Unread for the organization: the last message is the owner's and came after the last read. */
function isUnread(last, accountUserId, readAt) {
  if (!last || last.sender_id === accountUserId) return false;
  if (!readAt) return true;
  return Date.parse(last.created_at) > Date.parse(readAt);
}

async function orgReports(accountUserId) {
  const q = await supaAdmin
    .from("reports")
    .select(REPORT_FIELDS)
    .eq("user_id", accountUserId)
    .eq("type", "FOUND")
    .is("deleted_at", null)
    .limit(1000);
  if (q.error) throw q.error;
  return q.data || [];
}

/** Every conversation on the organization's found items, newest activity first. */
async function listInbox(org) {
  const reports = await orgReports(org.account_user_id);
  if (!reports.length) return { items: [], unread: 0 };
  const byId = new Map(reports.map((r) => [r.id, r]));
  const m = await supaAdmin
    .from("matches")
    .select("id,found_id,status,created_at")
    .in("found_id", [...byId.keys()])
    .in("status", CHAT_MATCH_STATUSES);
  if (m.error) throw m.error;
  const matches = m.data || [];
  if (!matches.length) return { items: [], unread: 0 };
  const ids = matches.map((x) => x.id);
  const [last, reads] = await Promise.all([
    supaAdmin.from("last_message_per_conversation").select("conversation_id,sender_id,body,created_at").in("conversation_id", ids),
    supaAdmin.from("organization_inbox_reads").select("match_id,last_read_at").eq("organization_id", org.id).in("match_id", ids),
  ]);
  if (last.error) throw last.error;
  if (reads.error) throw reads.error;
  const lastBy = new Map((last.data || []).map((x) => [x.conversation_id, x]));
  const readBy = new Map((reads.data || []).map((x) => [x.match_id, x.last_read_at]));
  const thumbs = await loadThumbnailUrls(supaAdmin, [...new Set(matches.map((x) => x.found_id))], { skipHeld: true });
  const items = matches
    .map((x) => {
      const r = byId.get(x.found_id);
      const l = lastBy.get(x.id) || null;
      return {
        matchId: x.id,
        reportId: x.found_id,
        title: r?.title || "",
        category: r?.category || null,
        subcategory_key: r?.subcategory_key || null,
        color: r?.color || null,
        brand: r?.brand || null,
        locationLabel: r?.location_label || null,
        handedOver: String(r?.status || "").toUpperCase() === "CLOSED" || !!r?.closed_at,
        thumbnailUrl: thumbs.get(x.found_id) || null,
        last: l ? { body: preview(l.body), at: l.created_at, fromOrg: l.sender_id === org.account_user_id } : null,
        unread: isUnread(l, org.account_user_id, readBy.get(x.id)),
        at: l?.created_at || x.created_at,
      };
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { items, unread: items.filter((i) => i.unread).length };
}

/** One conversation: the item, the messages (with the member behind each answer), marked read. */
async function loadThread(org, matchId, readerUserId, nameOf) {
  const m = await supaAdmin
    .from("matches")
    .select("id,status,score,created_at,found_id,found:found_id(user_id)")
    .eq("id", matchId)
    .maybeSingle();
  if (m.error) throw m.error;
  if (!m.data || m.data.found?.user_id !== org.account_user_id || !CHAT_MATCH_STATUSES.includes(m.data.status)) return null;
  const [r, msgs] = await Promise.all([
    supaAdmin.from("reports").select(REPORT_FIELDS).eq("id", m.data.found_id).maybeSingle(),
    supaAdmin.from("messages").select("id,sender_id,body,created_at").eq("conversation_id", matchId).order("created_at", { ascending: true }).limit(MAX_MESSAGES),
  ]);
  if (r.error) throw r.error;
  if (msgs.error) throw msgs.error;
  const list = msgs.data || [];
  const ownIds = list.filter((x) => x.sender_id === org.account_user_id).map((x) => x.id);
  const authors = new Map();
  if (ownIds.length) {
    const a = await supaAdmin.from("organization_message_authors").select("message_id,member_user_id").in("message_id", ownIds);
    if (a.error) throw a.error;
    for (const row of a.data || []) authors.set(row.message_id, row.member_user_id);
  }
  const names = await nameOf([...new Set(authors.values())]);
  const thumbs = await loadThumbnailUrls(supaAdmin, [m.data.found_id], { skipHeld: true });
  await markRead(org.id, matchId, readerUserId);
  const report = r.data || {};
  return {
    matchId,
    report: {
      id: report.id,
      title: report.title || "",
      category: report.category || null,
      subcategory_key: report.subcategory_key || null,
      color: report.color || null,
      brand: report.brand || null,
      locationLabel: report.location_label || null,
      occurredAt: report.occurred_at || report.created_at || null,
      handedOver: String(report.status || "").toUpperCase() === "CLOSED" || !!report.closed_at,
      thumbnailUrl: thumbs.get(m.data.found_id) || null,
    },
    messages: list.map((x) => {
      const fromOrg = x.sender_id === org.account_user_id;
      const author = fromOrg ? authors.get(x.id) : null;
      return { id: x.id, body: x.body, at: x.created_at, fromOrg, author: author ? names.get(author) || null : null };
    }),
  };
}

async function markRead(orgId, matchId, readerUserId) {
  const { error } = await supaAdmin
    .from("organization_inbox_reads")
    .upsert({ organization_id: orgId, match_id: matchId, last_read_at: new Date().toISOString(), read_by: readerUserId || null });
  if (error) console.warn("[org-inbox] mark read failed", error.message);
}

async function recordAuthor(orgId, messageId, memberUserId) {
  if (!messageId) return;
  const { error } = await supaAdmin
    .from("organization_message_authors")
    .insert({ message_id: messageId, organization_id: orgId, member_user_id: memberUserId });
  if (error) console.warn("[org-inbox] author not recorded", error.message);
}

module.exports = { listInbox, loadThread, markRead, recordAuthor, isUnread, CHAT_MATCH_STATUSES };
