// src/ui/AppErrorBoundary.tsx
// T1.9CP: when a screen crashes while drawing, the user sees a friendly screen ("something went
// wrong") with Try again and To the home screen, instead of a blank screen or a closed app. The
// error is sent to Sentry as a crash (not a handled warning). Sits inside I18nProvider so the
// text follows the app language.
import React from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Sentry, isSentryEnabled } from "../lib/sentry";
import { useI18n } from "../i18n/I18nProvider";
import { theme } from "./theme";
import { Button } from "./kit";

const SUPPORT_EMAIL = "support@lostorfound.app";

function ErrorScreen({ onRetry, onHome }: { onRetry: () => void; onHome: () => void }) {
  const { t } = useI18n();
  return (
    <SafeAreaView style={s.safe}>
      <View style={s.content}>
        <View style={s.icon}>
          <Ionicons name="refresh" size={44} color={theme.colors.brand} />
        </View>
        <Text style={s.title} accessibilityRole="header">
          {t("errorScreen.title")}
        </Text>
        <Text style={s.body}>{t("errorScreen.body")}</Text>
      </View>
      <View style={s.buttons}>
        <Button variant="brand" label={t("errorScreen.retry")} onPress={onRetry} />
        <Button variant="neutral" label={t("errorScreen.home")} onPress={onHome} />
        <Text style={s.contact}>
          {t("errorScreen.contact")}{" "}
          <Text style={s.link} accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
            {SUPPORT_EMAIL}
          </Text>
        </Text>
      </View>
    </SafeAreaView>
  );
}

type State = { failed: boolean };

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    if (!isSentryEnabled()) return;
    Sentry.withScope((scope) => {
      scope.setTag("area", "app.render");
      scope.setExtra("componentStack", String(info?.componentStack || "").slice(0, 4000));
      Sentry.captureException(error instanceof Error ? error : new Error(String(error)));
    });
  }

  private retry = () => this.setState({ failed: false });

  private home = () => {
    this.setState({ failed: false });
    setTimeout(() => {
      try {
        router.replace("/(tabs)");
      } catch {}
    }, 0);
  };

  render() {
    if (this.state.failed) return <ErrorScreen onRetry={this.retry} onHome={this.home} />;
    return this.props.children;
  }
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg, paddingHorizontal: 24, paddingBottom: 24 },
  content: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  icon: { width: 88, height: 88, borderRadius: 28, backgroundColor: theme.colors.brandSoft, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 26, fontWeight: "900", color: theme.colors.text, textAlign: "center" },
  body: { fontSize: 16, lineHeight: 24, color: theme.colors.textSecondary, textAlign: "center", maxWidth: 320 },
  buttons: { gap: 10 },
  contact: { marginTop: 6, fontSize: 13, lineHeight: 19, color: theme.colors.muted, textAlign: "center" },
  link: { color: theme.colors.brand, fontWeight: "700" },
});
