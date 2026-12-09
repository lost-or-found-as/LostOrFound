// src/lib/adminAccess.ts
// T1.9CR: the server answers 403 ADMIN_MFA_REQUIRED when an admin screen is opened without the
// admin's second step (for example straight from a notice). The screen then sends the admin to
// the code screen and back.

/** True when the error says the admin's second step (2FA) is missing. */
export function adminMfaNeeded(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null;
  return String(e?.code ?? e?.message ?? "") === "ADMIN_MFA_REQUIRED";
}
