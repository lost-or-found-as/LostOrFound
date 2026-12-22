import React from "react";
import { Stack } from "expo-router";
import { AuthProvider } from "../src/contexts/AuthContext";
import { I18nProvider } from "../src/i18n/I18nProvider";
// T1.9A: the shared header action shows "Log in" (not "Log out") for guests.
import { AuthHeaderAction } from "../src/ui/AuthHeaderAction";
import { ReportDraftProvider } from "../src/contexts/ReportDraftContext";
import { initializeSentry, Sentry } from "../src/lib/sentry";
import { usePushLanguageSync, usePushNotificationNavigation } from "../src/lib/pushNotifications";
import { useAuth } from "../src/contexts/AuthContext";
import { useI18n } from "../src/i18n/I18nProvider";
import { useIsGuest } from "../src/ui/AccountRequired";
// T1.9CP: a friendly screen instead of a blank one when a screen crashes.
import { AppErrorBoundary } from "../src/ui/AppErrorBoundary";
// T1.9DE: notice when the phone has no connection.
import { installConnectivityWatch } from "../src/lib/connectivity";
import { OfflineBanner } from "../src/ui/OfflineBanner";
import { UpdateRequired } from "../src/ui/UpdateRequired";
import { useQuickActionItems } from "../src/lib/quickActions";

installConnectivityWatch();
initializeSentry();
function PushBridge() {
  usePushNotificationNavigation();
  // T1.9F: keep the push language on the server equal to the app language.
  const { user } = useAuth();
  const { t, language } = useI18n();
  const isGuest = useIsGuest();
  // T1.9DN: long press on the app icon (builds with expo-quick-actions only).
  useQuickActionItems(t, language);
  usePushLanguageSync(language, user?.id, isGuest);
  return null;
}
function RootLayout() {
  return (
    <I18nProvider>
      <AppErrorBoundary>
      <AuthProvider>
        <ReportDraftProvider>
          <PushBridge />
          <Stack screenOptions={{ headerRight: () => <AuthHeaderAction /> }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(report)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="my-reports" options={{ headerShown: false }} />
            <Stack.Screen name="match" options={{ headerShown: false }} />
            <Stack.Screen
              name="matches/[matchId]"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="chat/[matchId]"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="notifications"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="push-settings"
              options={{ headerShown: false }}
            />
            <Stack.Screen name="start" options={{ headerShown: false }} />
            <Stack.Screen name="safety-reports" options={{ headerShown: false }} />
            <Stack.Screen
              name="report-details/[id]"
              options={{ headerShown: false }}
            />
          </Stack>
          <OfflineBanner />
          <UpdateRequired />
        </ReportDraftProvider>
      </AuthProvider>
      </AppErrorBoundary>
    </I18nProvider>
  );
}
export default Sentry.wrap(RootLayout);
