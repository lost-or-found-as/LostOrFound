// src/lib/noticeCounts.ts
// T1.9CB: unread notices split in two. "mine" are about the user's own cases (red count on Mine
// saker); "nearby" ask for help with someone else's case nearby (red count on Meldinger, where
// they now live under "Andres saker"). Older servers send only `count`; it is then all "mine".
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";

export type NoticeCounts = { mine: number; nearby: number };

const whole = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export async function fetchNoticeCounts(): Promise<NoticeCounts> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { mine: 0, nearby: 0 };
  const response = await fetch(`${API_BASE_URL}/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error ?? "NOTICE_COUNT_FAILED");
  if (body?.mine == null && body?.nearby == null) return { mine: whole(body?.count), nearby: 0 };
  return { mine: whole(body?.mine), nearby: whole(body?.nearby) };
}
