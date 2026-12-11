// src/ui/CaseStatsCard.tsx
// T1.9DL: «Siste 7 dager» on the owner's own case. Lost cases show three numbers and, when they
// are low, a nudge to share; found cases show one quiet line, and nothing when no one looked.
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { theme } from "./theme";
import { Button } from "./kit";
import { fetchCaseStats, LOW_WEEK, weekTotal, type CaseStats } from "../lib/caseStats";

type Props = { reportId: string; lost: boolean; onShare?: () => void };

export function CaseStatsCard({ reportId, lost, onShare }: Props) {
  const { t } = useI18n();
  const [stats, setStats] = useState<CaseStats | null>(null);
  useEffect(() => {
    let live = true;
    void fetchCaseStats(reportId)
      .then((s) => live && setStats(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [reportId]);
  if (!stats) return null;

  if (!lost) {
    if (stats.views <= 0) return null;
    return (
      <View style={[s.card, s.foundCard]} accessibilityRole="summary">
        <Ionicons name="eye-outline" size={20} color={theme.tone.success.icon} />
        <Text style={s.foundText}>{t("caseStats.foundViews", { count: stats.views })}</Text>
      </View>
    );
  }

  const tiles = [
    { key: "views", value: stats.views, label: t("caseStats.views") },
    { key: "nearby", value: stats.nearby, label: t("caseStats.nearby") },
    { key: "link", value: stats.linkOpens, label: t("caseStats.linkOpens") },
  ];
  const low = weekTotal(stats) < LOW_WEEK;
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          {t("caseStats.title")}
        </Text>
      </View>
      <View style={s.row}>
        {tiles.map((x) => (
          <View key={x.key} style={s.tile} accessible accessibilityLabel={`${x.value} ${x.label}`}>
            <Text style={s.number}>{x.value}</Text>
            <Text style={s.label}>{x.label}</Text>
          </View>
        ))}
      </View>
      <Text style={s.note}>{t("caseStats.note")}</Text>
      {low && onShare && (
        <View style={s.tip}>
          <Text style={s.tipTitle}>{t("caseStats.lowTitle")}</Text>
          <Text style={s.tipBody}>{t("caseStats.lowBody")}</Text>
          <Button label={t("caseStats.share")} variant="brand" onPress={onShare} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  head: { flexDirection: "row", alignItems: "center" },
  title: { flex: 1, fontSize: 17, fontWeight: "900", color: theme.colors.text },
  row: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, backgroundColor: theme.colors.brandSoft, borderRadius: 12, padding: 10, gap: 2 },
  number: { fontSize: 24, fontWeight: "900", color: theme.colors.brand },
  label: { fontSize: 12, fontWeight: "700", color: theme.colors.text },
  note: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary },
  tip: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A" },
  tipTitle: { fontSize: 15, fontWeight: "800", color: "#78350F" },
  tipBody: { fontSize: 14, lineHeight: 20, color: "#78350F" },
  foundCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: theme.tone.success.bg, borderColor: theme.tone.success.border },
  foundText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "700", color: theme.tone.success.fg },
});
