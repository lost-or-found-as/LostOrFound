// T1.9BJ: «Meldinger» – all conversations in one list (GET /inbox).
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";
import { getLastSeenMap } from "./unread";
import type { TranslationKey } from "../i18n/locales/en";

export type InboxItem = {
  kind: "MATCH" | "OBSERVATION";
  id: string;
  reportId: string;
  role: "OWNER" | "FINDER" | "HELPER";
  observationType?: "SEEN" | "FOUND";
  hasConversation?: boolean;
  subject: Record<string, any> | null;
  caseClosed: boolean;
  last: { body: string; at: string; mine: boolean } | null;
  at: string;
  // T1.9BL: the item's photo and the other person's helper level (only while bonus is on).
  thumbnail_url?: string | null;
  counterpart_helper?: { level: string; stars: number; returns: number } | null;
  unread?: boolean;
};

/** The key the chats use when they mark a conversation as seen on this phone. */
export function seenKey(item: Pick<InboxItem, "kind" | "id">) {
  return item.kind === "MATCH" ? item.id : `obs:${item.id}`;
}

export async function fetchInbox(): Promise<InboxItem[]> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw Object.assign(new Error("AUTH_REQUIRED"), { code: "AUTH_REQUIRED" });
  const [seen, r] = await Promise.all([
    getLastSeenMap().catch(() => ({} as Record<string, string>)),
    fetch(`${API_BASE_URL}/inbox`, { headers: { Authorization: `Bearer ${token}` } }),
  ]);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(String(j?.error || `HTTP_${r.status}`)), { code: String(j?.error || `HTTP_${r.status}`), status: r.status });
  const items: InboxItem[] = Array.isArray(j?.items) ? j.items : [];
  return items.map((item) => {
    const seenAt = seen[seenKey(item)];
    const fromOther = !!item.last && !item.last.mine;
    const unread = fromOther && (!seenAt || Date.parse(item.last!.at) > Date.parse(seenAt));
    return { ...item, unread };
  });
}

// T1.9BL: «Alle», «Mine saker» (I own the case) and «Jeg hjelper» (I found or saw something).
export type InboxFilter = "ALL" | "MINE" | "HELPING";

/** The role line under a conversation («Din sak», «Du hjelper» …). */
export function inboxRoleKey(item: InboxItem): TranslationKey {
  if (item.kind === "MATCH") return item.role === "OWNER" ? "messages.role.matchOwner" : "messages.role.matchFinder";
  if (item.role === "OWNER") return "messages.role.sightingOwner";
  return item.observationType === "FOUND" ? "messages.role.helperFound" : "messages.role.helperSeen";
}

/** Where a conversation opens. */
export function inboxHref(item: InboxItem): string {
  if (item.kind === "MATCH") return `/chat/${item.id}`;
  return item.hasConversation ? `/observation-chat/${item.id}` : `/observation/${item.id}`;
}

/** T1.9CY: Meldinger shows what is going on; a solved case stays only while it has an unread message. */
export function inboxVisible(items: InboxItem[]) {
  return items.filter((i) => !i.caseClosed || i.unread);
}

/** T1.9CY: other people's solved cases this user helped with, for Mine saker → Historikk. */
export function helpedSolved(items: InboxItem[]) {
  return items.filter((i) => i.caseClosed && i.role !== "OWNER").sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function inboxFilter(items: InboxItem[], filter: InboxFilter) {
  if (filter === "MINE") return items.filter((i) => i.role === "OWNER");
  if (filter === "HELPING") return items.filter((i) => i.role !== "OWNER");
  return items;
}
