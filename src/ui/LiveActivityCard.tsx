// src/ui/LiveActivityCard.tsx
// T1.9BT: «På låseskjermen» on the owner's open lost case. Shows nothing unless this phone can run
// Live Activities and the server switch is on.
// T1.9CU: only for a lost pet, as a switch at the top of the case, and turned on by itself right
// after the case is reported (autoStart). The owner can turn it off at any time.
import React, { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { InlineNotice } from "./InlineNotice";
import { theme } from "./theme";
import { haptic } from "../lib/haptics";
import { autoStartCaseActivity, findCaseActivity, liveActivitiesAvailable, startCaseActivity, stopCaseActivity } from "../lib/liveActivity";

type Props = { reportId: string; autoStart?: boolean; onAutoStarted?: () => void };

export function LiveActivityCard({ reportId, autoStart = false, onAutoStarted }: Props) {
  const { t, language } = useI18n();
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(false);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const ok = await liveActivitiesAvailable();
      if (!live) return;
      setAvailable(ok);
      if (!ok) return;
      if (await findCaseActivity(reportId)) {
        if (live) setOn(true);
        return;
      }
      if (autoStart && (await autoStartCaseActivity(reportId, language)) && live) {
        setOn(true);
        setAuto(true);
        onAutoStarted?.();
      }
    })().catch(() => live && setAvailable(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId, autoStart]);

  if (!available) return null;

  const toggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (next) {
        await startCaseActivity(reportId, language);
        setOn(true);
        haptic.success();
      } else {
        await stopCaseActivity(reportId);
        setOn(false);
        setAuto(false);
      }
    } catch (e: any) {
      haptic.warning();
      setError(t(String(e?.code || "") === "LIVE_START_FAILED" ? "liveActivity.error.start" : "liveActivity.error.generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.card, on && s.cardOn]}>
      <View style={s.row}>
        <Ionicons name="phone-portrait-outline" size={22} color={on ? theme.colors.brand : theme.colors.text} />
        <View style={s.texts}>
          <Text style={s.h2}>{t("liveActivity.title")}</Text>
          <Text style={s.body}>{t("liveActivity.body")}</Text>
        </View>
        <Switch
          accessibilityLabel={t("liveActivity.title")}
          value={on}
          disabled={busy}
          onValueChange={(v) => void toggle(v)}
          trackColor={{ true: theme.colors.brand, false: theme.colors.border }}
        />
      </View>
      {on && auto && <Text style={s.auto}>{t("liveActivity.autoOn")}</Text>}
      {!!error && <InlineNotice tone="warning" title={error} />}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 8, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  cardOn: { borderWidth: 2, borderColor: theme.colors.brand },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  texts: { flex: 1, gap: 2 },
  h2: { fontSize: 16, fontWeight: "900", color: theme.colors.text },
  body: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: theme.colors.textSecondary },
  auto: { fontSize: 14, lineHeight: 19, fontWeight: "700", color: theme.tone.success.fg },
});
