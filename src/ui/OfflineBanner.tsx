// src/ui/OfflineBanner.tsx
// T1.9DE: a calm grey strip when the phone has no connection, a short green one when it is back.
// It floats near the bottom (above tab bars and send buttons) so it never hides a screen's title
// or back button, and lets taps through.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../i18n/I18nProvider";
import { useConnectivity } from "../lib/connectivity";

export function OfflineBanner() {
  const state = useConnectivity();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  if (state === "online") return null;
  const back = state === "back";
  return (
    <View pointerEvents="none" style={[s.wrap, { bottom: insets.bottom + 96 }]}>
      <View
        style={[s.strip, back ? s.back : s.off]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <Ionicons name={back ? "checkmark" : "cloud-offline-outline"} size={20} color="#FFFFFF" />
        <View style={s.texts}>
          <Text style={s.title}>{t(back ? "offline.back" : "offline.title")}</Text>
          {!back && <Text style={s.body}>{t("offline.body")}</Text>}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, zIndex: 1000 },
  strip: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  off: { backgroundColor: "#334155" },
  back: { backgroundColor: "#15803D" },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
  body: { fontSize: 14, lineHeight: 19, color: "#E2E8F0" },
});
