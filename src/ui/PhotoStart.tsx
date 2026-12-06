// src/ui/PhotoStart.tsx
// T1.9CL: camera first for found items. A new found registration starts with "take a photo of
// what you found". The photo goes to the existing photo analysis (T1.9AI/T1.9AW), which suggests
// item, colours and brand on the form. Skipping opens the form as before. Lost items skip this step.
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { theme } from "./theme";
import { Button, ScreenHeader } from "./kit";

type Props = {
  busy?: boolean;
  onCamera: () => void;
  onAlbum: () => void;
  onSkip: () => void;
  onBack: () => void;
};

const STEPS = ["photoStart.step.one", "photoStart.step.two", "photoStart.step.three"] as const;

export function PhotoStart({ busy, onCamera, onAlbum, onSkip, onBack }: Props) {
  const { t } = useI18n();
  return (
    <View style={s.safe}>
      <ScreenHeader raised title={t("register.title.found")} onBack={onBack} />
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.icon}>
          <Ionicons name="camera-outline" size={40} color={theme.colors.brand} />
        </View>
        <Text style={s.title} accessibilityRole="header">
          {t("photoStart.found.title")}
        </Text>
        <Text style={s.body}>{t("photoStart.found.body")}</Text>
        <View style={s.steps}>
          {STEPS.map((step, i) => (
            <View key={step} style={s.step}>
              <View style={s.stepBadge}>
                <Text style={s.stepBadgeText}>{i + 1}</Text>
              </View>
              <Text style={s.stepText}>{t(step)}</Text>
            </View>
          ))}
        </View>
        <Text style={s.tip}>{t("photoStart.tip")}</Text>
        <View style={s.buttons}>
          <Button variant="brand" label={t("photoStart.found.camera")} onPress={onCamera} busy={busy} />
          <Button variant="neutral" label={t("photoStart.found.album")} onPress={onAlbum} disabled={busy} />
          <Button variant="neutral" style={s.skip} label={t("photoStart.found.skip")} onPress={onSkip} disabled={busy} />
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  icon: {
    width: 76,
    height: 76,
    borderRadius: 24,
    backgroundColor: theme.colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: 8,
  },
  title: { fontSize: 24, fontWeight: "900", color: theme.colors.text, textAlign: "center" },
  body: { fontSize: 16, lineHeight: 22, color: theme.colors.textSecondary, textAlign: "center" },
  steps: {
    gap: 10,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBadge: { width: 26, height: 26, borderRadius: 13, backgroundColor: theme.colors.brand, alignItems: "center", justifyContent: "center" },
  stepBadgeText: { color: "#FFFFFF", fontWeight: "900", fontSize: 13 },
  stepText: { flex: 1, fontSize: 15, fontWeight: "700", color: theme.colors.text },
  tip: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary, textAlign: "center" },
  buttons: { gap: 10, marginTop: 6 },
  skip: { borderColor: "transparent", backgroundColor: "transparent" },
});
