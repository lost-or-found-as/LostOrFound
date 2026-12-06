// src/ui/PushAskSheet.tsx
// T1.9CG: «Vil du få beskjed med en gang?» after a case is registered (sketch «Push og intro»).
// Shown only while its screen is in front, after the confirmation sheet has closed.
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// expo-router 58 has its own copy of React Navigation: hooks must come from expo-router, never
// from @react-navigation/native (a second copy has no navigation and throws, T1.9CH).
import { useIsFocused } from "expo-router";
import { useI18n } from "../i18n/I18nProvider";
import { BottomSheet, Button } from "./kit";
import { theme } from "./theme";
import { markAsked, pushAskDecision } from "../lib/pushAsk";
import { registerPushInstallation } from "../lib/pushNotifications";

type Props = {
  /** True once the moment has come (case just registered, confirmation closed, signed in). */
  ready: boolean;
  /** The item, for the text («svart lommebok»); empty uses a general text. */
  item?: string;
};

export function PushAskSheet({ ready, item }: Props) {
  const { language, t } = useI18n();
  const focused = useIsFocused();
  const [decided, setDecided] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || decided || !focused) return;
    setDecided(true);
    void pushAskDecision(language).then((d) => {
      if (d === "ask") {
        void markAsked();
        setOpen(true);
      }
    });
  }, [ready, decided, focused, language]);

  const close = () => setOpen(false);
  const turnOn = async () => {
    setBusy(true);
    try {
      await registerPushInstallation(language);
    } catch {
      // Said no in the phone's own box, or offline: Profile → Pushvarsler can do it later.
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <BottomSheet visible={open && focused} onClose={close} accessibilityLabel={t("pushAsk.later")}>
      <View style={s.icon}>
        <Ionicons name="notifications-outline" size={32} color={theme.colors.brand} />
      </View>
      <Text style={s.title} accessibilityRole="header">
        {t("pushAsk.title")}
      </Text>
      <Text style={s.body}>{item ? t("pushAsk.body", { item }) : t("pushAsk.bodyGeneral")}</Text>
      <Button label={t("pushAsk.turnOn")} variant="brand" onPress={() => void turnOn()} busy={busy} />
      <Button label={t("pushAsk.later")} variant="neutral" onPress={close} />
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  icon: {
    alignSelf: "center",
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.text, textAlign: "center" },
  body: { fontSize: 15, lineHeight: 21, color: theme.colors.textSecondary, textAlign: "center" },
});
