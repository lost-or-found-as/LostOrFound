// src/lib/userError.ts
// T1.9E: the only way an error becomes text for the user.
// Known error codes (server codes, Supabase Auth codes, app codes, network failures) map to
// translated text. Anything unknown gets the screen's own friendly fallback text and is sent to
// Sentry, so raw technical messages never reach the user.
import type { TranslationKey } from "../i18n/locales/en";
import { reportHandledError } from "./sentry";

type Translate = (key: TranslationKey) => string;

// Exact codes. Server codes are UPPER_SNAKE; Supabase Auth codes are lower_snake.
const EXACT: Record<string, TranslationKey> = {
  // Session and access
  UNAUTHORIZED: "errors.authBody",
  LOGIN_REQUIRED: "errors.authBody",
  // T1.9BZ: no session (signed out) reads as "log in", not as missing information.
  AUTH_REQUIRED: "errors.authBody",
  NO_SESSION: "errors.authBody",
  MISSING_BEARER_TOKEN: "errors.authBody",
  INVALID_TOKEN: "errors.authBody",
  GUEST_NOT_ALLOWED: "errors.guestNotAllowed",
  ACCOUNT_REQUIRED_FOR_LOST: "errors.guestNotAllowed",
  NOT_ALLOWED: "errors.notAllowed",
  AREA_ALERT_ACCESS_DENIED: "errors.notAllowed",
  // T1.9GN: Apple's own sign-in failed (often no Apple ID signed in on the device).
  ERR_REQUEST_UNKNOWN: "errors.appleSignInFailed",
  ERR_REQUEST_FAILED: "errors.appleSignInFailed",
  ERR_REQUEST_NOT_HANDLED: "errors.appleSignInFailed",
  APPLE_SIGNIN_UNAVAILABLE: "errors.appleSignInFailed",
  APPLE_NO_TOKEN: "errors.appleSignInFailed",
  // Network
  NETWORK_ERROR: "errors.networkBody",
  NETWORK_TIMEOUT: "errors.timeout",
  TIMEOUT: "errors.timeout",
  // Rules
  REPORT_CLOSED: "errors.reportClosed",
  LOST_EXTENSION_LIMIT: "errors.lostExtensionLimit",
  LOST_EXTENSION_TOO_EARLY: "errors.lostExtensionTooEarly",
  LONG_TERM_ACTIVE: "errors.longTermActive",
  // T1.9L: limits per user and per address.
  FOUND_REPORT_DAILY_LIMIT: "errors.foundReportLimit",
  MESSAGE_RATE_LIMIT: "errors.messageRateLimit",
  OBSERVATION_DAILY_LIMIT: "errors.observationLimit",
  TOO_MANY_REQUESTS: "errors.rateLimited",
  // T1.9M: report and block in chat.
  CHAT_CLOSED: "errors.chatClosed",
  ACCOUNT_SUSPENDED: "errors.accountSuspended",
  REPORT_ALREADY_OPEN: "errors.reportAlreadyOpen",
  // T1.9P
  ACCOUNT_DELETE_FAILED: "profile.deleteAccount.failed",
  RESOLUTION_ALREADY_PENDING: "errors.resolutionAlreadyPending",
  OWNER_CANNOT_OBSERVE_OWN_REPORT: "errors.ownReport",
  WATCH_AREA_LIMIT_REACHED: "errors.watchAreaLimit",
  QUERY_TOO_SHORT: "errors.queryTooShort",
  IMAGE_UPLOAD_FAILED: "errors.imageUpload",
  // T1.9BC: limits on big changes when editing (shown in the new form).
  CRITICAL_EDIT_COOLDOWN: "report.create.you.recently.changed.the.item.time",
  CRITICAL_EDIT_LIMIT_REACHED: "report.create.you.can.still.update.the.description",
  // T1.9BI: the reward cannot be lowered after someone has been in touch.
  REWARD_LOCKED: "register.reward.lockedError",
  // T1.9BM: the case was solved more than 7 days ago.
  CHAT_CLOSED_AFTER_SOLVED: "chat.solvedClosed",
  MATCH_PREVIEW_ONLY: "match.previewOnly",
  // T1.9BP: trust tools.
  CODE_WRONG: "trust.err.codeWrong",
  CODE_LOCKED: "trust.codeLocked",
  CODE_USED: "trust.err.codeUsed",
  CASE_RESOLVED: "trust.err.resolved",
  QUESTION_LIMIT: "trust.err.questionLimit",
  QUESTION_OPEN: "trust.err.questionOpen",
  THANKS_TEXT_NOT_ALLOWED: "trust.err.thanksText",
  THANKS_ALREADY_SENT: "trust.err.thanksSent",
  // T1.9AY: protection of public content.
  EMAIL_NOT_VERIFIED: "errors.emailNotVerified",
  PUBLIC_TEXT_NOT_ALLOWED: "errors.publicText",
  REPORT_HIDDEN: "errors.reportHidden",
  // T1.9ER: photos checked before strangers are alerted; locked while a campaign runs.
  PHOTO_CHECK_PENDING: "publicGate.pendingBody",
  PHOTO_NOT_ALLOWED: "publicGate.heldTitle",
  CASE_LOCKED: "publicGate.lockedError",
  CANNOT_REPORT_OWN_CASE: "errors.cannotReportOwn",
  // T1.9GK: claims before the chat opens.
  CLAIM_DETAIL_TOO_SHORT: "claim.err.tooShort",
  CLAIM_DETAIL_TOO_LONG: "claim.err.tooLong",
  CLAIM_PENDING: "claim.err.pending",
  NO_PENDING_CLAIM: "claim.err.noPending",
  // T1.9GV: «Mine dyr»
  PET_LIMIT: "pets.err.limit",
  PET_PHOTO_LIMIT: "pets.err.photoLimit",
  // T1.9AE: store purchases
  STORE_NOT_READY: "purchases.storeNotReady",
  STORE_PRODUCT_NOT_FOUND: "purchase.productMissingBody",
  PRODUCT_NOT_IN_STORE: "purchase.productMissingBody",
  PURCHASE_PENDING: "purchase.pendingBody",
  PURCHASE_FAILED: "purchase.failedBody",
  PURCHASE_NOT_CONFIRMED: "purchase.notConfirmedBody",
  TRANSACTION_ALREADY_USED: "purchase.failedBody",
  REVENUECAT_NOT_CONFIGURED: "purchases.storeNotReady",
  // App validation (AuthContext)
  EMAIL_PASSWORD_REQUIRED: "errors.auth.emailPasswordRequired",
  PASSWORD_TOO_SHORT: "errors.auth.weakPassword",
  // Supabase Auth
  invalid_credentials: "errors.auth.invalidCredentials",
  email_not_confirmed: "errors.auth.emailNotConfirmed",
  user_already_exists: "errors.auth.userExists",
  email_exists: "errors.auth.userExists",
  weak_password: "errors.auth.weakPassword",
  email_address_invalid: "errors.auth.invalidEmail",
  validation_failed: "errors.invalidInput",
  over_email_send_rate_limit: "errors.rateLimited",
  over_request_rate_limit: "errors.rateLimited",
  over_sms_send_rate_limit: "errors.rateLimited",
  anonymous_provider_disabled: "errors.serviceBody",
  // T1.9BY: Supabase's own name for a request that failed on the way (no answer, network down).
  AuthRetryableFetchError: "errors.networkBody",
};

// Patterns for messages from libraries and older server routes that send plain English text.
const PATTERNS: [RegExp, TranslationKey][] = [
  [/invalid login credentials/i, "errors.auth.invalidCredentials"],
  [/email not confirmed/i, "errors.auth.emailNotConfirmed"],
  [/user already registered/i, "errors.auth.userExists"],
  [/password should be/i, "errors.auth.weakPassword"],
  [/rate limit/i, "errors.rateLimited"],
  // T1.9CT: expo/fetch says "fetch failed: <reason>" in the phone's language (e.g. "avbrutt" when
  // the connection dropped or the server restarted): a network problem, not "something went wrong".
  [/network request failed|failed to fetch|fetch failed|network ?error|load failed/i, "errors.networkBody"],
  [/timeout|timed out|aborterror/i, "errors.timeout"],
  [/^(missing bearer token|invalid token|unauthorized|jwt expired)$/i, "errors.authBody"],
  [/not allowed|access_denied|forbidden/i, "errors.notAllowed"],
  [/not[ _]found|not_available/i, "errors.notFound"],
  [/^(invalid_|missing_)|_required$| required$/i, "errors.invalidInput"],
];

function candidates(error: any): string[] {
  if (error == null) return [];
  if (typeof error === "string") return [error];
  const out: string[] = [];
  for (const v of [error.code, error.error, error.serverMessage, error.message, error.name]) {
    if (typeof v === "string" && v.trim()) out.push(v.trim());
  }
  return out;
}

function statusOf(error: any): number {
  const s = Number(error?.status ?? error?.statusCode ?? 0);
  return Number.isFinite(s) ? s : 0;
}

// Returns the translation key for a known error, or null.
export function knownErrorKey(error: unknown): TranslationKey | null {
  const list = candidates(error);
  for (const c of list) {
    const exact = EXACT[c] ?? EXACT[c.toUpperCase().replace(/[\s-]+/g, "_")];
    if (exact) return exact;
  }
  for (const c of list) {
    for (const [re, key] of PATTERNS) if (re.test(c)) return key;
  }
  const status = statusOf(error);
  if (status === 401) return "errors.authBody";
  if (status === 403) return "errors.notAllowed";
  if (status === 404) return "errors.notFound";
  if (status === 429) return "errors.rateLimited";
  if (status >= 500) return "errors.serviceBody";
  return null;
}

// Text to show the user for an error. `fallbackKey` is the screen's own message for this action.
// `area` tags the Sentry report for unknown errors; pass null when the caller already reported it.
export function userErrorMessage(
  error: unknown,
  t: Translate,
  fallbackKey: TranslationKey,
  area: string | null = "ui",
): string {
  const key = knownErrorKey(error);
  const code = candidates(error)[0];
  if (key) return withTestCode(t(key), code);
  if (area) reportHandledError(error, area, code && /^[A-Za-z_]+$/.test(code) ? code : undefined);
  return withTestCode(t(fallbackKey), code);
}

// T1.9L: the technical code is shown in small text under the message, so a failure can be
// traced without guessing. T1.9BE: shown in every build (TestFlight runs the production build);
// only clean codes such as REPORT_LOAD_FAILED pass, never raw server text.
const SHOW_ERROR_CODES = true;

export function withTestCode(text: string, code: string | undefined, show = SHOW_ERROR_CODES): string {
  if (!show || !code) return text;
  const clean = code.trim().slice(0, 80);
  // Only constant-style codes (REPORT_LOAD_FAILED, HTTP_500); never words or raw server text.
  if (!/^[A-Z][A-Z0-9_.:-]*$/.test(clean)) return text;
  return `${text}\n(${clean})`;
}

// Error with a stable English code, for throwing inside the app.
export function codedError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}
