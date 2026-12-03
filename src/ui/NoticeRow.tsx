// src/ui/NoticeRow.tsx
// T1.9CB: one row that opens the notice list (Varsler) from Mine saker or Meldinger, now that
// Varsler has no tab of its own. Shows a red count when something is new.
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "./theme";

type Props = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  body: string;
  count: number;
  onPress: () => void;
};

export function NoticeRow({ icon, title, body, count, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Ionicons name={icon} size={20} color={theme.colors.brand} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={styles.body} numberOfLines={1}>{body}</Text>
      </View>
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
        </View>
      )}
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  pressed: { opacity: 0.86 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: theme.colors.brandSoft, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 1 },
  title: { color: theme.colors.text, fontSize: 15, fontWeight: "900" },
  body: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: "600" },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
});
