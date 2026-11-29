// app/(tabs)/_layout.tsx
// T1.9BZ: five tabs: Forside, Mine saker, Meldinger, Varsler, Profil. The three middle screens are
// shown inside their tabs, so the bar stays while you move around; it is hidden only in focused
// tasks (registering, chat, map, payment), which open on top. Registering starts on Forside.
// The active tab is the blue of the logo with a soft pill behind the icon; unread messages and
// notices show a red count.
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Tabs, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/contexts/AuthContext";
import { useI18n } from "../../src/i18n/I18nProvider";
import { API_BASE_URL } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import { fetchInbox } from "../../src/lib/inbox";
import { theme } from "../../src/ui/theme";
import { isAnonymousUser } from "../../src/lib/authGate";
import { haptic } from "../../src/lib/haptics";

async function getUnreadCount(token: string): Promise<number> {
  const response = await fetch(`${API_BASE_URL}/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error ?? "Could not fetch unread notifications");
  const count = Number(data?.count ?? 0);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

const badgeText = (n: number) => (n > 0 ? (n > 99 ? "99+" : n) : undefined);

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export default function TabsLayout() {
  const pathname = usePathname();
  const { session } = useAuth();
  const { t } = useI18n();
  const isGuest = isAnonymousUser(session?.user as any);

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

  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);

  const refreshUnread = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setUnreadCount(0);
        setUnreadChats(0);
        return;
      }
      const [notices, inbox] = await Promise.all([
        getUnreadCount(token).catch(() => 0),
        fetchInbox().catch(() => []),
      ]);
      setUnreadCount(notices);
      setUnreadChats(inbox.filter((item) => item.unread).length);
    } catch {
      setUnreadCount(0);
      setUnreadChats(0);
    }
  }, []);

  useEffect(() => {
    if (!session || isGuest) {
      setUnreadCount(0);
      setUnreadChats(0);
      return;
    }
    refreshUnread();
  }, [session, isGuest, pathname, refreshUnread]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.brand,
        tabBarInactiveTintColor: theme.colors.muted,
        tabBarLabelStyle: styles.label,
        tabBarStyle: styles.bar,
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
      <Tabs.Screen name="cases" options={{ title: t("tabs.cases"), tabBarIcon: tabIcon("folder-open", "folder-open-outline", true) }} />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t("messages.title"),
          tabBarBadge: badgeText(unreadChats),
          tabBarIcon: tabIcon("chatbubbles", "chatbubbles-outline", true),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: t("notifications.title"),
          tabBarBadge: badgeText(unreadCount),
          tabBarIcon: tabIcon("notifications", "notifications-outline", true),
        }}
      />
      <Tabs.Screen name="profile" options={{ title: t("tabs.profile"), tabBarIcon: tabIcon("person", "person-outline") }} />

      <Tabs.Screen name="report" options={{ href: null }} />
      <Tabs.Screen name="matches" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 80,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  label: {
    fontSize: 11,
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
    fontSize: 10,
    fontWeight: "900",
  },
});
