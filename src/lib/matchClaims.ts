// src/lib/matchClaims.ts
// T1.9GK: claims before the chat opens (server: T1.9GJ). For a found item (not a pet) the owner
// describes something that does not show in the photo; the finder approves (chat opens), rejects
// (the owner may try again) or flags it. The server decides when this is needed (claim_required).
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";
import { codedError } from "./userError";

export type MatchClaimStatus = "PENDING" | "APPROVED" | "REJECTED" | "FLAGGED";
export type MatchClaim = {
  id: string;
  status: MatchClaimStatus;
  detail: string;
  mine: boolean;
  created_at: string;
  decided_at: string | null;
};
export type ClaimDecision = "APPROVE" | "REJECT" | "FLAG";

export const CLAIM_DETAIL_MIN = 5;
export const CLAIM_DETAIL_MAX = 500;

/** Same tidying as the server: whitespace folded, ends trimmed. */
export function tidyClaimDetail(text: string): string {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

export function claimDetailReady(text: string): boolean {
  const n = tidyClaimDetail(text).length;
  return n >= CLAIM_DETAIL_MIN && n <= CLAIM_DETAIL_MAX;
}

/** The latest claim was turned down (rejected or flagged): the owner may describe again. */
export function claimTurnedDown(claim: MatchClaim | null | undefined): boolean {
  return claim?.status === "REJECTED" || claim?.status === "FLAGGED";
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw codedError("LOGIN_REQUIRED");
  const r = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(codedError(String(data?.error || "CLAIM_FAILED")), { status: r.status });
  return data as T;
}

export function sendClaim(matchId: string, detail: string) {
  return post<{ ok: boolean; claim: MatchClaim }>(`/matches/${encodeURIComponent(matchId)}/claim`, { detail: tidyClaimDetail(detail) });
}

export function decideClaim(matchId: string, decision: ClaimDecision) {
  return post<{ ok: boolean; claim: MatchClaim }>(`/matches/${encodeURIComponent(matchId)}/claim/decide`, { decision });
}
