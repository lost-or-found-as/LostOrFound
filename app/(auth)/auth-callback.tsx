// app/(auth)/auth-callback.tsx
// Supabase may return tokens in the URL hash (#access_token=...).
// Set the session with access_token and refresh_token.
// PKCE callbacks using ?code=... are handled with exchangeCodeForSession().

import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as Linking from "expo-linking";

import { supabase } from "../../src/lib/supabase";
import { useI18n } from "../../src/i18n/I18nProvider";
import { userErrorMessage } from "../../src/lib/userError";
import { ensureProfileRow } from "../../src/lib/profile";
import { theme } from "../../src/ui/theme";

function getHashParams(url: string) {
  const hash = url.split("#")[1] || "";
  const p = new URLSearchParams(hash);
  const obj: Record<string, string> = {};
  for (const [k, v] of p.entries()) obj[k] = v;
  return obj;
}

function getQueryParam(url: string, key: string) {
  // T1.9BZ: the query ends where the hash starts (lostorfound://auth-callback?next=…#access_token=…).
  const idx = url.indexOf("?");
  if (idx === -1) return null;
  const qs = url.slice(idx + 1).split("#")[0];
  const p = new URLSearchParams(qs);
  return p.get(key);
}

/**
 * T1.9EN: on Android a Google or Vipps sign-in comes back twice: the in-app browser hands the URL to
 * the sign-in code, and Android also opens this screen with the link. The one-time code can be used
 * once, and this screen sometimes gets the link without it. So it first looks for a session that
 * the other path made, waiting up to a few seconds, before it says something went wrong.
 */
async function sessionSoon(ms = 4000): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (realSession((await supabase.auth.getSession()).data.session)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return realSession((await supabase.auth.getSession()).data.session);
}

/** A signed-in account, not a guest session (guests also have one). */
function realSession(session: any): boolean {
  return !!session?.user && session.user.is_anonymous !== true;
}

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const url = Linking.useLinkingURL();

  const [status, setStatus] = useState<"idle" | "working" | "ok" | "error">("idle");
  const [message, setMessage] = useState<string>("");


  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!url) return;

      try {
        setStatus("working");
        setMessage(t("auth.callback.completingMessage"));

        // 1) Hash-token flow
        const hash = getHashParams(url);
        // T1.9EY: Supabase sends errors back in the link (?error=…&error_code=…&error_description=…).
        // Say so plainly and keep the real reason for Sentry, unless the other path signed in anyway.
        const errCode = getQueryParam(url, "error_code") || hash.error_code || getQueryParam(url, "error") || hash.error;
        if (errCode && !(await sessionSoon(2500))) {
          const desc = getQueryParam(url, "error_description") || hash.error_description || "";
          throw Object.assign(new Error(`OAUTH_CALLBACK_ERROR ${errCode}: ${decodeURIComponent(desc.replace(/\+/g, " "))}`), { code: "OAUTH_PROVIDER_ERROR" });
        }
        const access_token = hash.access_token;
        const refresh_token = hash.refresh_token;

        if (access_token && refresh_token) {
          const setSession = (supabase.auth as any).setSession;
          if (typeof setSession !== "function") {
            throw new Error("supabase.auth.setSession() is unavailable. Update @supabase/supabase-js to v2.");
          }
          const { error } = await setSession.call(supabase.auth, { access_token, refresh_token });
          if (error) throw error;
        } else {
          // 2) PKCE code flow
          const code = getQueryParam(url, "code");
          const exchange = (supabase.auth as any).exchangeCodeForSession;
          if (code && typeof exchange === "function") {
            const { error } = await exchange.call(supabase.auth, url);
            // T1.9EN: the code may already have been used by the other path; a session means it worked.
            if (error && !(await sessionSoon(2500))) throw error;
          } else if (await sessionSoon()) {
            // T1.9EN: signed in by the in-app browser path; nothing to do here.
          } else {
            throw new Error(
              "No access_token/refresh_token was found in the callback URL. Check the Supabase redirect URLs."
            );
          }
        }

        // T1.9CO: a first sign-in through a link also gets its profile row, as the login screen does.
        const uid = (await supabase.auth.getSession()).data.session?.user?.id;
        if (uid) await ensureProfileRow(uid).catch(() => {});

        if (cancelled) return;
        setStatus("ok");
        setMessage(t("auth.callback.successMessage"));

        // T1.9S: a password-reset link continues to "Velg nytt passord".
        const next = getQueryParam(url, "next");
        // T1.9BZ: an invitation sent from Supabase also ends in "choose a password" (the invited
        // user has none yet).
        const recovery = next === "new-password" || hash.type === "recovery" || hash.type === "invite";
        setTimeout(() => {
          router.replace(recovery ? ("/(auth)/new-password" as any) : "/(tabs)");
        }, 250);
      } catch (e: any) {
        if (cancelled) return;
        setStatus("error");
        // T1.9EY: an error Supabase sent back gets a plain message; the reason goes to Sentry.
        setMessage(userErrorMessage(e, t, e?.code === "OAUTH_PROVIDER_ERROR" ? "auth.callback.providerError" : "auth.callback.unknownError", "auth.callback"));
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [url, router]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.safe}>
        <View style={styles.card}>
          <Text style={styles.title}>{t("auth.callback.title")}</Text>
          <Text style={styles.sub}>
            {status === "working" || status === "idle" ? t("auth.callback.wait") : status === "ok" ? t("auth.callback.done") : t("auth.callback.failed")}
          </Text>

          <View style={{ height: 14 }} />

          {status === "working" || status === "idle" ? (
            <ActivityIndicator />
          ) : status === "ok" ? (
            <Text style={styles.ok}>{message}</Text>
          ) : (
            <>
              <Text style={styles.errTitle}>{t("auth.callback.error")}</Text>
              <Text style={styles.err}>{message}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace("/(auth)/login")}
                style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.btnTxt}>{t("auth.callback.back")}</Text>
              </Pressable>
            </>
          )}

        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg, paddingHorizontal: 18, justifyContent: "center" },
  card: { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 16, padding: 16 },
  title: { fontSize: 20, fontWeight: "900", color: theme.colors.text },
  sub: { marginTop: 6, color: theme.colors.textSecondary, fontWeight: "700" },
  ok: { color: "#065F46", fontWeight: "800" },
  errTitle: { color: "#991B1B", fontWeight: "900", marginTop: 6 },
  err: { color: "#991B1B", marginTop: 6 },
  btn: { marginTop: 14, backgroundColor: theme.colors.primary, minHeight: 48, justifyContent: "center", borderRadius: 12, alignItems: "center" },
  btnTxt: { color: "#fff", fontWeight: "900" },
});
