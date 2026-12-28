// src/lib/heldPhotosAdmin.ts
// T1.9GM: admin list of photos the automatic check held back (server: /safety/admin/held-photos).
// The check keeps deciding on its own; this only lets the admin correct it.
import { safetyRequest } from "./chatSafety";
import type { TranslationKey } from "../i18n/locales/en";

export type HeldReason = "PERSON" | "NUDITY" | "DOCUMENT" | "VIOLENCE" | "OTHER";
export type HeldPhoto = {
  id: string;
  reportId: string;
  reason: HeldReason;
  heldAt: string | null;
  report: {
    type: string | null;
    title: string | null;
    category: string | null;
    subcategory_key: string | null;
    subcategory_custom: string | null;
  };
  photoUrl: string | null;
};
export type HeldAction = "RELEASE" | "KEEP";

export const HELD_REASON_KEYS: Record<HeldReason, TranslationKey> = {
  PERSON: "heldPhotos.reason.PERSON",
  NUDITY: "heldPhotos.reason.NUDITY",
  DOCUMENT: "heldPhotos.reason.DOCUMENT",
  VIOLENCE: "heldPhotos.reason.VIOLENCE",
  OTHER: "heldPhotos.reason.OTHER",
};

export function heldReasonKey(reason: string | null | undefined): TranslationKey {
  return HELD_REASON_KEYS[(reason as HeldReason) in HELD_REASON_KEYS ? (reason as HeldReason) : "OTHER"];
}

export async function fetchHeldPhotos(): Promise<HeldPhoto[]> {
  return (await safetyRequest<{ items: HeldPhoto[] }>("/admin/held-photos")).items || [];
}

export function decideHeldPhoto(id: string, action: HeldAction) {
  return safetyRequest<{ ok: true; decision: string }>(`/admin/held-photos/${encodeURIComponent(id)}/decide`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}
