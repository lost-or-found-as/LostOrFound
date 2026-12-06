"use strict";
const { supaAdmin } = require("../supabaseClient");
const { normalizeLanguage } = require("./languages");
const { localizedPair } = require("./messages");
const policy = require("./pushPolicy");

function localized(value, language) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  return value[normalizeLanguage(language)] || value.en || value.no || "";
}
// T1.9AX: push: false keeps it in the app only (bonus notices).
async function notifyUser({ userId, type, entityType, entityId, title, body, titles, bodies, data = {}, push = true }) {
  // T1.9F: in-app text uses the language of the phone the user used most recently.
  const installations = await supaAdmin
    .from("push_installations")
    .select("installation_id,expo_push_token,language,last_seen_at")
    .eq("user_id", userId)
    .eq("active", true)
    .order("last_seen_at", { ascending: false });
  const preferredLanguage = installations.data?.[0]?.language || "no";
  const inAppTitle = localized(titles || title, preferredLanguage);
  const inAppBody = localized(bodies || body, preferredLanguage);
  const row = {
    user_id: userId,
    type,
    entity_type: entityType,
    entity_id: entityId,
    title: inAppTitle,
    body: inAppBody,
  };
  // T1.9BT fix: keys and values, so the list can follow the app's language later.
  const titleKey = titles?.__key || null;
  const bodyKey = bodies?.__key || null;
  const keyed = titleKey || bodyKey
    ? { title_key: titleKey, body_key: bodyKey, text_params: { title: titles?.__params || null, body: bodies?.__params || null } }
    : {};
  let inserted = await supaAdmin.from("notifications").insert({ ...row, ...keyed }).select("id").single();
  // Before the migration has run, the columns are missing: store the text alone.
  if (inserted.error && Object.keys(keyed).length && /title_key|body_key|text_params/.test(String(inserted.error.message || ""))) {
    inserted = await supaAdmin.from("notifications").insert(row).select("id").single();
  }

  if (inserted.error) console.warn("[notify] in-app failed", inserted.error.message);
  // T1.9BT: something happened for this user; their Live Activities are recounted shortly.
  try {
    require("./liveActivities").nudgeUser(userId);
  } catch (e) {
    console.warn("[notify] live activity nudge failed", e?.message ?? e);
  }
  if (!push) return { inApp: !inserted.error, push: 0 };
  return deliverPush({
    userId,
    type,
    entityType,
    entityId,
    notificationId: inserted.data?.id || null,
    title,
    body,
    titles,
    bodies,
    data,
    inApp: !inserted.error,
  });
}

const CHAT_TYPES = new Set(["NEW_MESSAGE", "OBSERVATION_MESSAGE"]);

function isDeadToken(ticket) {
  return ticket?.status === "error" && ticket?.details?.error === "DeviceNotRegistered";
}

/**
 * T1.9CG: sends the push for a stored notice, if the push rules allow it (lib/pushPolicy.js).
 * Marks the notice with push_sent_at, or push_skipped and the reason. Used for new notices and by
 * the match push job for notices the database made.
 */
async function deliverPush({ userId, type, entityType, entityId, notificationId = null, title, body, titles, bodies, data = {}, inApp = true }) {
  const result = { inApp, push: 0 };
  let q = await supaAdmin
    .from("push_installations")
    .select("installation_id,expo_push_token,language,time_zone,last_seen_at")
    .eq("user_id", userId)
    .eq("active", true)
    .order("last_seen_at", { ascending: false });
  // Before the T1.9CG migration the time_zone column is missing: carry on without it.
  if (q.error && /time_zone/.test(String(q.error.message || ""))) {
    q = await supaAdmin
      .from("push_installations")
      .select("installation_id,expo_push_token,language,last_seen_at")
      .eq("user_id", userId)
      .eq("active", true)
      .order("last_seen_at", { ascending: false });
  }
  if (q.error || !q.data?.length) return result;

  const mark = async (fields) => {
    if (!notificationId) return;
    const u = await supaAdmin.from("notifications").update(fields).eq("id", notificationId);
    if (u.error && !/push_sent_at|push_skipped/.test(String(u.error.message || ""))) console.warn("[notify] push mark failed", u.error.message);
  };

  const decision = await policy.checkPush(supaAdmin, { userId, type, entityId, notificationId, timeZone: q.data[0].time_zone });
  if (!decision.send) {
    await mark({ push_skipped: decision.reason });
    return { ...result, skipped: decision.reason };
  }

  // Several unread messages in one chat: "3 new messages" instead of "a new message".
  let chatBodies = null;
  if (CHAT_TYPES.has(String(type))) {
    const unread = await policy.unreadCount(supaAdmin, { userId, type, entityId });
    if (unread > 1) chatBodies = localizedPair("push.newMessages.body", { count: unread });
  }

  // T1.9CB: the red number on the app icon. iOS only changes it when a push carries it, so each
  // push sends the user's unread notices. The app sets the exact number (with unread chats) when
  // it is opened.
  let badge;
  try {
    const unread = await supaAdmin.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null);
    if (!unread.error && Number.isFinite(unread.count)) badge = Math.min(99, Math.max(0, unread.count));
  } catch (e) {
    console.warn("[notify] badge count failed", e?.message ?? e);
  }

  const deliveries = q.data.map((x) => ({
    installation: x,
    message: {
      to: x.expo_push_token,
      sound: "default",
      title: localized(titles || title, x.language),
      body: localized(chatBodies || bodies || body, x.language),
      data: { type, targetKind: entityType, targetId: entityId, ...data },
      ...(badge != null ? { badge } : {}),
    },
  }));

  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "Accept-Encoding": "gzip, deflate",
    },
    body: JSON.stringify(deliveries.map((x) => x.message)),
  });

  const sent = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.warn("[notify] push failed", sent);
    policy.noteTickets(0, deliveries.length);
    return result;
  }

  const tickets = Array.isArray(sent?.data) ? sent.data : [];
  const now = new Date().toISOString();
  const rows = deliveries.map((delivery, index) => {
    const ticket = tickets[index] || {};
    const ok = ticket.status === "ok";
    return {
      user_id: userId,
      installation_id: delivery.installation.installation_id,
      notification_type: type,
      notification_key: `${type}:${entityType}:${entityId}:${notificationId || now}:${delivery.installation.installation_id}`,
      status: ok ? "TICKET_OK" : "TICKET_ERROR",
      expo_ticket_id: ticket.id || null,
      error_code: ticket?.details?.error || null,
      error_message: ticket?.message || null,
      created_at: now,
    };
  });

  if (rows.length) {
    const logged = await supaAdmin.from("push_delivery_log").insert(rows);
    if (logged.error) console.warn("[notify] delivery log failed", logged.error.message);
  }

  // T1.9CG: a phone that no longer exists (app removed) gets no more pushes.
  const dead = deliveries.filter((d, i) => isDeadToken(tickets[i])).map((d) => d.installation.installation_id);
  if (dead.length) {
    const off = await supaAdmin
      .from("push_installations")
      .update({ active: false, disabled_at: now, disabled_reason: "DeviceNotRegistered", updated_at: now })
      .eq("user_id", userId)
      .in("installation_id", dead);
    if (off.error) console.warn("[notify] dead token cleanup failed", off.error.message);
  }

  const okCount = rows.filter((row) => row.status === "TICKET_OK").length;
  policy.noteSent(okCount);
  policy.noteTickets(okCount, rows.length - okCount);
  if (okCount) await mark({ push_sent_at: now, push_skipped: null });

  return { ...result, push: okCount, tickets };
}

module.exports = { notifyUser, deliverPush };
