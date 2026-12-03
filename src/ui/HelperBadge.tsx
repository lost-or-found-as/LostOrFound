// src/ui/HelperBadge.tsx
// T1.9AX: the other party's helper level in a chat header: level, stars and number of returns.
// Never the balance. Renders nothing without a level.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { LEVEL_ICONS, type HelperStatus } from "../lib/helperBonus";
import { theme } from "./theme";

export function HelperBadge({ helper }: { helper: HelperStatus | null }) {
  const { t } = useI18n();
  // T1.9CC: «Hjelper · Leveringer: 1» said little. Now it reads as a plain fact about the other
  // person, and only when they have returned something before.
  if (!helper || !(helper.returns > 0)) return null;
  const text = t("bonus.returnedBefore", { count: helper.returns });
  return (
    <View style={styles.row} accessibilityLabel={text}>
      <Ionicons name={LEVEL_ICONS[helper.level] as any} size={14} color={theme.tone.info.icon} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -4 },
  text: { fontSize: 13, fontWeight: "700", color: theme.tone.info.fg },
});
