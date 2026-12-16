// app/push-settings.tsx
// Push notifications for this device: status, enable, test and disable.
// T1.9W: kit header, one status card with an icon per state (on / off / blocked), in-screen
// notices for success and errors, and a confirmation before turning notifications off.
import { requireAccount } from "../src/ui/AccountRequired";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../src/ui/theme";
import { useI18n } from "../src/i18n/I18nProvider";
import {
  DEFAULT_PUSH_PREFERENCES,
  getCurrentPushInstallationState,
  getPushPermissionState,
  getPushPreferences,
  savePushPreference,
  type PushPreferences,
  openPushNotificationSettings,
  registerPushInstallation,
  sendPushTest,
  unregisterPushInstallation,
  type PushPermissionState,
} from "../src/lib/pushNotifications";
import { Button, ConfirmSheet, InfoButton, ScreenHeader } from "../src/ui/kit";
import { InlineNotice } from "../src/ui/InlineNotice";
import type { TranslationKey } from "../src/i18n/locales/en";

// T1.9CG: what each switch covers (sketch «Push og intro»).
const SWITCHES: { key: keyof PushPreferences; title: TranslationKey; body: TranslationKey }[] = [
  { key: "matches", title: "pushSettings.kind.matches.title", body: "pushSettings.kind.matches.body" },
  { key: "nearby", title: "pushSettings.kind.nearby.title", body: "pushSettings.kind.nearby.body" },
  { key: "bonus", title: "pushSettings.kind.bonus.title", body: "pushSettings.kind.bonus.body" },
];

type Feedback = { tone: "success" | "error"; body: string };
type VisualState = "on" | "off" | "blocked";

const STATE_LOOK: Record<VisualState, { icon: React.ComponentProps<typeof Ionicons>["name"]; fg: string; bg: string }> = {
  on: { icon: "notifications-outline", fg: theme.tone.success.icon, bg: "#DCFCE7" },
  off: { icon: "notifications-off-outline", fg: theme.colors.textSecondary, bg: theme.colors.chipBg },
  blocked: { icon: "notifications-off-outline", fg: theme.tone.warning.icon, bg: theme.tone.warning.bg },
};

function PushSettingsScreen() {
  const router = useRouter();
  const { language, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [permission, setPermission] =
    useState<PushPermissionState>("undetermined");
  const [installationActive, setInstallationActive] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [prefs, setPrefs] = useState<PushPreferences>(DEFAULT_PUSH_PREFERENCES);
  const [prefsError, setPrefsError] = useState(false);
  useEffect(() => {
    void getPushPreferences()
      .then(setPrefs)
      .catch(() => {
        // Not signed in or offline: the switches show the default (all on).
      });
  }, []);
  const toggle = async (key: keyof PushPreferences, value: boolean) => {
    const before = prefs;
    setPrefs({ ...prefs, [key]: value });
    setPrefsError(false);
    try {
      setPrefs(await savePushPreference(key, value));
    } catch {
      setPrefs(before);
      setPrefsError(true);
    }
  };

  const refresh = useCallback(async () => {
    try {
      const [permissionState, installationState] = await Promise.all([
        getPushPermissionState(),
        getCurrentPushInstallationState(),
      ]);
      setPermission(permissionState);
      setInstallationActive(installationState.active);
    } catch {
      setPermission(
        await getPushPermissionState().catch(
          (): PushPermissionState => "undetermined",
        ),
      );
      setInstallationActive(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => listener.remove();
  }, [refresh]);

  const messageForError = (error: any) => {
    const code = String(error?.message ?? error ?? "");
    if (code === "NO_ACTIVE_PUSH_INSTALLATION")
      return t("pushSettings.noActiveInstallation");
    if (code === "PUSH_PERMISSION_NOT_GRANTED")
      return t("pushSettings.permissionNotGranted");
    if (code === "LOGIN_REQUIRED") return t("pushSettings.loginRequired");
    return t("pushSettings.genericError");
  };

  const enable = async () => {
    setFeedback(null);
    try {
      setBusy(true);
      await registerPushInstallation(language);
      await refresh();
      setFeedback({ tone: "success", body: t("pushSettings.enabledSuccessBody") });
    } catch (error: any) {
      await refresh();
      setFeedback({ tone: "error", body: messageForError(error) });
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setFeedback(null);
    try {
      setBusy(true);
      await unregisterPushInstallation();
      await refresh();
      setFeedback({ tone: "success", body: t("pushSettings.disabledSuccessBody") });
    } catch (error: any) {
      setFeedback({ tone: "error", body: messageForError(error) });
    } finally {
      setBusy(false);
      setConfirmDisable(false);
    }
  };

  // T1.9EU: «Send testvarsel» only in the staging build; users switch notices off and on instead.
  const isStagingBuild = process.env.EXPO_PUBLIC_APP_ENV === "staging";

  const test = async () => {
    setFeedback(null);
    try {
      setBusy(true);
      await sendPushTest();
      setFeedback({ tone: "success", body: t("pushSettings.testSuccessBody") });
    } catch (error: any) {
      await refresh();
      setFeedback({ tone: "error", body: messageForError(error) });
    } finally {
      setBusy(false);
    }
  };

  // One device status: on only when the system allows it and this installation is registered.
  const visual: VisualState =
    permission === "denied" ? "blocked" : installationActive && permission === "granted" ? "on" : "off";
  const look = STATE_LOOK[visual];
  const stateTitle =
    visual === "on"
      ? t("pushSettings.stateOn")
      : visual === "blocked"
        ? t("pushSettings.permissionDeniedTitle")
        : t("pushSettings.stateOff");
  const stateBody =
    visual === "on"
      ? t("pushSettings.stateOnBody")
      : visual === "blocked"
        ? t("pushSettings.permissionDeniedBody")
        : t("pushSettings.permissionIntro");

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.safe}>
        <ScreenHeader
          title={t("pushSettings.push.notifications")}
          onBack={() => router.back()}
          // T1.9BA
          right={<InfoButton title={t("pushSettings.info.title")} body={t("pushSettings.info.body")} />}
        />
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            {loading ? (
              <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
            ) : (
              <>
                <View
                  style={styles.statusRow}
                  accessible
                  accessibilityLabel={`${t("pushSettings.deviceStatus")}: ${stateTitle}`}
                >
                  <View style={[styles.statusIcon, { backgroundColor: look.bg }]}>
                    <Ionicons name={look.icon} size={22} color={look.fg} />
                  </View>
                  <View style={styles.statusText}>
                    <Text style={styles.statusTitle}>{stateTitle}</Text>
                    <Text style={styles.statusSubtitle}>{t("pushSettings.onThisDevice")}</Text>
                  </View>
                </View>
                <Text style={styles.body}>{stateBody}</Text>
                {permission === "denied" ? (
                  <Button
                    label={t("pushSettings.openSettings")}
                    disabled={busy}
                    onPress={() => void openPushNotificationSettings()}
                  />
                ) : !installationActive ? (
                  <Button
                    label={t("pushSettings.enableOnDevice")}
                    busy={busy}
                    onPress={() => void enable()}
                  />
                ) : isStagingBuild ? (
                  <Button
                    label={t("pushSettings.send.test.notification")}
                    variant="neutral"
                    busy={busy}
                    onPress={() => void test()}
                  />
                ) : null}
              </>
            )}
          </View>

          {!!feedback && (
            <InlineNotice
              tone={feedback.tone}
              icon={feedback.tone === "success" ? "checkmark-circle-outline" : "alert-circle-outline"}
              title={feedback.tone === "success" ? t("pushSettings.successTitle") : t("pushSettings.could.not.complete")}
              body={feedback.body}
              style={styles.notice}
            />
          )}

          {!loading && permission !== "denied" && installationActive && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[styles.textButton, busy && styles.disabled]}
              onPress={() => setConfirmDisable(true)}
            >
              <Text style={styles.textButtonText}>{t("pushSettings.disableFromApp")}</Text>
            </Pressable>
          )}

          {!loading && installationActive && permission !== "denied" && (
            <>
              <Text style={styles.sectionLabel} accessibilityRole="header">
                {t("pushSettings.kinds.title")}
              </Text>
              <View style={[styles.card, styles.switchCard]}>
                {SWITCHES.map((sw, i) => (
                  <View key={sw.key} style={[styles.switchRow, i > 0 && styles.switchDivider]}>
                    <View style={styles.switchText}>
                      <Text style={styles.switchTitle}>{t(sw.title)}</Text>
                      <Text style={styles.switchBody}>{t(sw.body)}</Text>
                    </View>
                    <Switch
                      accessibilityLabel={t(sw.title)}
                      value={prefs[sw.key]}
                      onValueChange={(v) => void toggle(sw.key, v)}
                      trackColor={{ false: theme.colors.fieldBorder, true: theme.colors.brand }}
                      thumbColor="#FFFFFF"
                      ios_backgroundColor={theme.colors.fieldBorder}
                    />
                  </View>
                ))}
              </View>
              {prefsError && (
                <InlineNotice tone="error" icon="alert-circle-outline" title={t("pushSettings.could.not.complete")} body={t("pushSettings.kinds.saveError")} style={styles.notice} />
              )}
              <Text style={styles.note}>{t("pushSettings.kinds.night")}</Text>
              <Text style={styles.note}>{t("pushSettings.kinds.account")}</Text>
            </>
          )}

          <Text style={styles.note}>{t("pushSettings.simplePermissionNote")}</Text>
        </ScrollView>
      </View>

      <ConfirmSheet
        visible={confirmDisable}
        title={t("pushSettings.disableConfirmTitle")}
        body={t("pushSettings.disableConfirmBody")}
        confirmLabel={t("pushSettings.disableConfirm")}
        cancelLabel={t("pushSettings.cancel")}
        destructive
        busy={busy}
        onConfirm={() => void disable()}
        onCancel={() => setConfirmDisable(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  container: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32, gap: 12 },
  card: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  loader: { marginVertical: 22 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statusText: { flex: 1 },
  statusTitle: { fontSize: 17, fontWeight: "900", color: theme.colors.text },
  statusSubtitle: { marginTop: 1, fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  body: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.textSecondary },
  notice: { marginTop: 0 },
  textButton: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  textButtonText: { fontSize: 15, fontWeight: "800", color: theme.colors.dangerStrong },
  disabled: { opacity: 0.5 },
  note: { fontSize: 13, lineHeight: 19, fontWeight: "600", color: theme.colors.textSecondary },
  sectionLabel: { marginTop: 8, fontSize: 13, fontWeight: "800", letterSpacing: 0.5, color: theme.colors.muted, textTransform: "uppercase" },
  switchCard: { paddingVertical: 4, gap: 0 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 },
  switchDivider: { borderTopWidth: 1, borderTopColor: theme.colors.divider },
  switchText: { flex: 1, gap: 3 },
  switchTitle: { fontSize: 16, fontWeight: "800", color: theme.colors.text },
  switchBody: { fontSize: 13, lineHeight: 18, color: theme.colors.muted },
});

// T1.9A: registered accounts only; guests see the account-required screen.
export default requireAccount(PushSettingsScreen);
