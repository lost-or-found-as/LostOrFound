// app/org-receipt.tsx
// T1.9FJ: shown after a staff member registers a found item for their organization. The case
// belongs to the organization, so the app does not open it; the next item is one tap away.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useI18n } from "../src/i18n/I18nProvider";
import { theme } from "../src/ui/theme";
import { Button } from "../src/ui/kit";

export default function OrgReceiptScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ title?: string; org?: string }>();
  const title = typeof params.title === "string" ? params.title.trim() : "";
  const org = typeof params.org === "string" ? params.org.trim() : "";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <View style={styles.content}>
        <View style={styles.check}>
          <Ionicons name="checkmark" size={36} color={theme.tone.success.icon} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {t("orgReceipt.title", { org })}
        </Text>
        <Text style={styles.body}>{title ? t("orgReceipt.body", { title }) : t("orgReceipt.bodyNoTitle")}</Text>
        <View style={styles.actions}>
          <Button label={t("orgReceipt.another")} onPress={() => router.replace({ pathname: "/(report)/register", params: { type: "FOUND" } })} />
          <Button label={t("orgReceipt.done")} variant="neutral" onPress={() => router.replace("/(tabs)")} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  content: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center", gap: 16 },
  check: { width: 72, height: 72, borderRadius: 36, backgroundColor: theme.tone.success.bg, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.text, textAlign: "center" },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "600", color: theme.colors.textSecondary, textAlign: "center" },
  actions: { alignSelf: "stretch", gap: 10, marginTop: 8 },
});
