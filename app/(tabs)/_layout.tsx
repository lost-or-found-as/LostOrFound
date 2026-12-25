// app/(tabs)/_layout.tsx
// T1.9CB: four tabs: Forside, Mine saker, Meldinger, Profil. Varsler has no tab any more: notices
// about your own cases count on Mine saker, requests for help nearby count on Meldinger (with the
// unread chats), and both lists open from a row on those screens.
// T1.9BZ: five tabs: Forside, Mine saker, Meldinger, Varsler, Profil. The three middle screens are
// shown inside their tabs, so the bar stays while you move around; it is hidden only in focused
// tasks (registering, chat, map, payment), which open on top. Registering starts on Forside.
// The active tab is the blue of the logo with a soft pill behind the icon; unread messages and
// notices show a red count.
import React, { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tabs, usePathname } from "expo-router";
import * as Notifications from "expo-notifications";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/contexts/AuthContext";
import { useI18n } from "../../src/i18n/I18nProvider";
import { fetchInbox } from "../../src/lib/inbox";
import { fetchNoticeCounts, onNoticesChanged } from "../../src/lib/noticeCounts";
import { theme } from "../../src/ui/theme";
import { isAnonymousUser } from "../../src/lib/authGate";
import { haptic } from "../../src/lib/haptics";
import { useQuickActionNavigation } from "../../src/lib/quickActions";

const badgeText = (n: number) => (n > 0 ? (n > 99 ? "99+" : n) : undefined);

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { session } = useAuth();
  const { t } = useI18n();
  const isGuest = isAnonymousUser(session?.user as any);
  // T1.9DS: long press on the app icon opens the chosen screen (navigation is ready here).
  // T1.9FZ: while that jump is on its way, Forside is covered so it does not flash past.
  const quickJumping = useQuickActionNavigation();

  // T1.9A: guests see a small lock on features that need an account.
  const withLock = (icon: React.ReactNode) =>
    isGuest ? (
      <View>
        {icon}
        <View style={styles.lock}>
          <Ionicons name="lock-closed" size={10} color="#FFFFFF" />
        </View>
      </View>
    ) : (
      icon
    );

  // T1.9BZ: the icon sits on a soft blue pill when its tab is active.
  const tabIcon = (on: IconName, off: IconName, locked = false) =>
    ({ color, focused }: { color: unknown; focused: boolean }) => {
      const icon = <Ionicons name={focused ? on : off} color={color as string} size={23} />;
      return <View style={[styles.pill, focused && styles.pillOn]}>{locked ? withLock(icon) : icon}</View>;
    };

  const [caseNotices, setCaseNotices] = useState(0);
  const [inboxCount, setInboxCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    try {
      const [notices, inbox] = await Promise.all([
        fetchNoticeCounts().catch(() => ({ mine: 0, nearby: 0 })),
        fetchInbox().catch(() => []),
      ]);
      const chats = inbox.filter((item) => item.unread).length;
      setCaseNotices(notices.mine);
      setInboxCount(chats + notices.nearby);
      // T1.9CB: the red number on the app icon is the same as the two tab counts together.
      void Notifications.setBadgeCountAsync(notices.mine + notices.nearby + chats).catch(() => {});
    } catch {
      setCaseNotices(0);
      setInboxCount(0);
    }
  }, []);

  useEffect(() => {
    if (!session || isGuest) {
      setCaseNotices(0);
      setInboxCount(0);
      void Notifications.setBadgeCountAsync(0).catch(() => {});
      return;
    }
    refreshUnread();
  }, [session, isGuest, pathname, refreshUnread]);

  // T1.9CC: reading a notice or a chat updates the counts at once.
  useEffect(() => {
    if (!session || isGuest) return;
    return onNoticesChanged(() => void refreshUnread());
  }, [session, isGuest, refreshUnread]);

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.colors.brand,
          tabBarInactiveTintColor: theme.colors.muted,
          tabBarLabelStyle: styles.label,
          // T1.9EM: on Android the app is drawn behind the system buttons (edge to edge); the bar
          // grows by the bottom inset so Samsung's button row no longer covers the tabs.
          tabBarStyle: Platform.OS === "android" ? [styles.bar, { height: 70 + insets.bottom, paddingBottom: 10 + insets.bottom }] : styles.bar,
          tabBarBadgeStyle: styles.badge,
          tabBarHideOnKeyboard: true,
          // T1.9BQ: tab labels keep their size with very large text (iOS shows the large-content
          // viewer on long press instead), so the bar never breaks.
          tabBarAllowFontScaling: false,
        }}
        // T1.9BQ: a light tick when switching tabs.
        screenListeners={{ tabPress: () => haptic.tap() }}
      >
        <Tabs.Screen name="index" options={{ title: t("tabs.home"), tabBarIcon: tabIcon("home", "home-outline") }} />
        <Tabs.Screen
          name="cases"
          options={{
            title: t("tabs.cases"),
            tabBarBadge: badgeText(caseNotices),
            tabBarIcon: tabIcon("folder-open", "folder-open-outline", true),
          }}
        />
        <Tabs.Screen
          name="inbox"
          options={{
            title: t("messages.title"),
            tabBarBadge: badgeText(inboxCount),
            tabBarIcon: tabIcon("chatbubbles", "chatbubbles-outline", true),
          }}
        />
        <Tabs.Screen name="profile" options={{ title: t("tabs.profile"), tabBarIcon: tabIcon("person", "person-outline") }} />

        <Tabs.Screen name="alerts" options={{ href: null }} />
        <Tabs.Screen name="report" options={{ href: null }} />
        <Tabs.Screen name="matches" options={{ href: null }} />
      </Tabs>
      {quickJumping && <View pointerEvents="none" style={styles.quickCover} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  quickCover: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.colors.bg },
  bar: {
    height: 80,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  label: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
  },
  pill: {
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pillOn: {
    backgroundColor: theme.colors.brandSoft,
  },
  lock: {
    position: "absolute",
    top: -3,
    right: -7,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#475569",
    borderWidth: 2,
    borderColor: theme.colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    backgroundColor: "#DC2626",
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },
});
