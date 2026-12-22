// src/ui/UpdateCard.tsx
// T1.9FS: a card on Home when a newer build exists: «Update» opens TestFlight / Play (the stores
// after launch), «Later» hides it until an even newer build comes.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { useAppUpdate } from "../lib/appUpdate";
import { Button } from "./kit";
import { theme } from "./theme";

export function UpdateCard() {
  const { t } = useI18n();
  const update = useAppUpdate();
  if (update.kind !== "soft") return null;
  return (
    <View style={s.card} accessibilityRole="summary">
      <View style={s.row}>
        <Ionicons name="download-outline" size={26} color={theme.tone.info.icon} />
        <View style={s.texts}>
          <Text style={s.title} accessibilityRole="header">{t("update.soft.title")}</Text>
          <Text style={s.body}>{t("update.soft.body")}</Text>
        </View>
      </View>
      <View style={s.buttons}>
        <Button label={t("update.open")} onPress={update.open} variant="brand" style={s.button} />
        <Button label={t("update.later")} onPress={update.later} variant="secondary" style={s.button} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderColor: theme.tone.info.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: "800", color: theme.colors.text },
  body: { fontSize: 14, color: theme.colors.textSecondary },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
});
