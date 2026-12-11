// src/lib/caseStats.ts
// T1.9DL: the owner's numbers for a case: last 7 days and in total. Numbers only, never who.
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";

export type CaseStats = {
  days: number;
  views: number;
  linkOpens: number;
  nearby: number;
  total: { views: number; linkOpens: number; nearby: number };
};

/** Below this many in a week the card suggests sharing the case. */
export const LOW_WEEK = 10;

export const weekTotal = (s: CaseStats | null) => (s ? s.views + s.linkOpens + s.nearby : 0);

export async function fetchCaseStats(reportId: string): Promise<CaseStats | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  const r = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(reportId)}/stats`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const s = j?.stats;
  if (!s) return null;
  const n = (v: unknown) => Math.max(0, Number(v) || 0);
  return {
    days: n(s.days) || 7,
    views: n(s.views),
    linkOpens: n(s.linkOpens),
    nearby: n(s.nearby),
    total: { views: n(s.total?.views), linkOpens: n(s.total?.linkOpens), nearby: n(s.total?.nearby) },
  };
}
