// src/lib/socialSignIn.ts
// T1.9BV: sign in with Apple (iPhone, native sheet) and Google (both platforms).
// - Apple: the app gets an ID token from iOS and hands it to Supabase with a nonce, so a stolen
//   token cannot be replayed. Only the e-mail is asked for (no name). The one-time authorization
//   code goes to our server, which keeps Apple's refresh token so it can be revoked when the
//   account is deleted (Apple requires that).
// - Google: Supabase's sign-in page in a secure in-app browser that hands the session straight
//   back (T1.9CO: Android too; the auth-callback link stays for e-mail links).
import { Platform } from "react-native";
import * as Localization from "expo-localization";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";
import { rememberGuestForClaim } from "./guestClaim";
import { codedError } from "./userError";

/** True on an iPhone that can show Sign in with Apple. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** The user closed the Apple or Google sheet: not an error to show. */
export function isCancelled(e: unknown): boolean {
  const code = String((e as any)?.code || "");
  return code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED" || code === "SIGN_IN_CANCELLED";
}

async function sendAppleCode(authorizationCode: string | null) {
  if (!authorizationCode) return;
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) return;
    await fetch(`${API_BASE_URL}/account/apple-token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ authorizationCode }),
    });
  } catch (e) {
    // Sign-in already worked; the server only needs this to revoke Apple's access on deletion.
    console.warn("[signin] apple code not sent", e);
  }
}

export async function signInWithApple(): Promise<void> {
  if (!(await appleSignInAvailable())) throw codedError("APPLE_SIGNIN_UNAVAILABLE");
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  // T1.9BY: Apple's sheet opens first, before anything waits on Supabase, so the button always
  // answers. The guest session is remembered afterwards (with a time limit), still before the
  // new sign-in replaces it.
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    nonce: hashedNonce,
  });
  if (!credential.identityToken) throw codedError("APPLE_NO_TOKEN");
  await rememberGuestForClaim();
  const { error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;
  await sendAppleCode(credential.authorizationCode);
}

function paramsFrom(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const query = url.includes("?") ? url.slice(url.indexOf("?") + 1).split("#")[0] : "";
  const hash = url.includes("#") ? url.slice(url.indexOf("#") + 1) : "";
  for (const part of [query, hash]) for (const [k, v] of new URLSearchParams(part).entries()) out[k] = v;
  return out;
}

/** Finishes a sign-in from the URL Supabase sent back (tokens in the hash, or a code). */
export async function completeSignInFromUrl(url: string): Promise<void> {
  const p = paramsFrom(url);
  // T1.9EY: keep Supabase's own reason (error_description) for Sentry; the user gets a plain message.
  if (p.error || p.error_description)
    throw Object.assign(new Error(`OAUTH_CALLBACK_ERROR ${String(p.error_code || p.error || "OAUTH_FAILED")}: ${String(p.error_description || "")}`), { code: "OAUTH_PROVIDER_ERROR" });
  if (p.access_token && p.refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
    if (error) throw error;
    return;
  }
  if (p.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(p.code);
    if (error) throw error;
    return;
  }
  throw codedError("OAUTH_NO_SESSION");
}

/** Google (iPhone and Android): a secure in-app browser that returns straight to the app. */
export async function signInWithGoogleInApp(): Promise<void> {
  await signInInApp("google");
}

// T1.9CE: Vipps Login is a custom OIDC provider in Supabase ("custom:vipps"). The secure in-app
// browser opens Vipps' page, which hands over to the Vipps app on the phone and comes back.
// Only identity is used: no payments go through Vipps.
export const VIPPS_PROVIDER = "custom:vipps";

/** Vipps is only offered to people in Norway: phone region Norway, or the app in Norwegian. */
export function vippsMarket(language: string): boolean {
  let region = "";
  try {
    region = String(Localization.getLocales()?.[0]?.regionCode || "").toUpperCase();
  } catch {
    region = "";
  }
  return region === "NO" || language === "no";
}

/** True when the server says Vipps Login is switched on. Any failure hides the button. */
export async function vippsLoginEnabled(): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE_URL}/auth/providers`);
    if (!r.ok) return false;
    const data = await r.json().catch(() => ({}));
    return data?.vipps === true;
  } catch {
    return false;
  }
}

export async function signInWithVipps(): Promise<void> {
  await signInInApp(VIPPS_PROVIDER);
}

async function signInInApp(provider: string): Promise<void> {
  await rememberGuestForClaim();
  const redirectTo = Linking.createURL("auth-callback");
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: provider as any, options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  if (!data?.url) throw codedError("OAUTH_NOT_READY");
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  // T1.9EN: on Android the link can also open the auth-callback screen, which may finish the
  // sign-in first. A session that exists by now means the sign-in worked, whichever path did it.
  const signedIn = async () => {
    const user = (await supabase.auth.getSession()).data.session?.user;
    return !!user && user.is_anonymous !== true;
  };
  if (result.type !== "success" || !result.url) {
    if (await signedIn()) return;
    throw codedError("SIGN_IN_CANCELLED");
  }
  try {
    await completeSignInFromUrl(result.url);
  } catch (e) {
    if (await signedIn()) return;
    throw e;
  }
}
