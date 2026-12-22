// src/ui/UpdateRequired.tsx
// T1.9FS: covers the app when the installed build is older than the oldest that still works.
// Only «Update»: used when an old build would break something. The user's cases are not touched.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useI18n } from "../i18n/I18nProvider";
import { useAppUpdate } from "../lib/appUpdate";
import { Button } from "./kit";
import { theme } from "./theme";

export function UpdateRequired() {
  const { t } = useI18n();
  const update = useAppUpdate();
  if (update.kind !== "forced") return null;
  return (
    <View style={s.cover} accessibilityViewIsModal>
      <SafeAreaView style={s.safe}>
        <View style={s.icon}>
          <Ionicons name="download-outline" size={48} color={theme.tone.info.icon} />
        </View>
        <Text style={s.title} accessibilityRole="header">{t("update.forced.title")}</Text>
        <Text style={s.body}>{t("update.forced.body")}</Text>
        <View style={s.spacer} />
        <Button label={t("update.open")} onPress={update.open} variant="brand" style={s.button} />
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  cover: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.colors.card, zIndex: 1000, elevation: 1000 },
  safe: { flex: 1, paddingHorizontal: 24, paddingTop: 80, paddingBottom: 24, alignItems: "center", gap: 16 },
  icon: { width: 96, height: 96, borderRadius: 24, backgroundColor: theme.tone.info.bg, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 26, fontWeight: "900", color: theme.colors.text, textAlign: "center" },
  body: { fontSize: 16, lineHeight: 24, color: theme.colors.textSecondary, textAlign: "center" },
  spacer: { flex: 1 },
  button: { alignSelf: "stretch" },
});
