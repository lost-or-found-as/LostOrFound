// src/ui/admin/RecentCasesList.tsx
// T1.9EP: admin list of the newest cases (last 7 days) with their first photo, so a junk photo or
// an offensive case can be hidden at once, before anyone reports it. A hidden case can be shown
// again here. Same server actions as the reported list (hide / restore).
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ImageViewing from "react-native-image-viewing";
import { useI18n } from "../../i18n/I18nProvider";
import { formatDateTimeCustom } from "../../i18n/formatters";
import { caseTitle } from "../../lib/caseDisplay";
import { userErrorMessage } from "../../lib/userError";
import { fetchRecentCases, hideCase, restoreCase, type RecentCase } from "../../lib/contentAdmin";
import { Button, ConfirmSheet, EmptyState } from "../kit";
import { InlineNotice } from "../InlineNotice";
import { theme } from "../theme";

type Pending = { kind: "hide" | "restore"; item: RecentCase } | null;

export function RecentCasesList({ onChanged }: { onChanged?: () => Promise<void> | void }) {
  const { language, t } = useI18n();
  const [items, setItems] = useState<RecentCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await fetchRecentCases());
      setError(null);
    } catch (e) {
      setError(userErrorMessage(e, t, "errors.generic", "admin.recent"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (pending.kind === "hide") await hideCase(pending.item.reportId);
      else await restoreCase(pending.item.reportId);
      setPending(null);
      await load();
      await onChanged?.();
    } catch (e) {
      setPending(null);
      setError(userErrorMessage(e, t, "errors.generic", "admin.recent"));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ActivityIndicator style={s.spinner} />;

  return (
    <View style={s.list}>
      <Text style={s.intro}>{t("admin.recent.intro")}</Text>
      {!!error && <InlineNotice tone="error" title={error} actionLabel={t("errors.retry")} onAction={() => void load()} />}
      {!error && items.length === 0 && <EmptyState icon="images-outline" title={t("admin.recent.empty")} />}
      {items.map((it) => {
        const r = it.report;
        const hidden = !!r.hidden_at;
        const when = it.createdAt
          ? formatDateTimeCustom(new Date(it.createdAt), language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
          : "";
        const meta = [t(r.type === "FOUND" ? "admin.content.found" : "admin.content.lost"), when, r.location_label || ""].filter(Boolean).join(" · ");
        return (
          <View key={it.reportId} style={s.card}>
            {it.photoUrl ? (
              <Pressable accessibilityRole="imagebutton" accessibilityLabel={t("admin.recent.openPhoto")} onPress={() => setViewer(it.photoUrl)}>
                <Image source={{ uri: it.photoUrl }} style={s.thumb} />
              </Pressable>
            ) : (
              <View style={[s.thumb, s.thumbEmpty]}>
                <Ionicons name="image-outline" size={20} color={theme.colors.textSecondary} accessibilityLabel={t("admin.recent.noPhoto")} />
              </View>
            )}
            <View style={s.body}>
              <View style={s.top}>
                <Text style={s.title} numberOfLines={1}>{caseTitle(r as any, language)}</Text>
                {hidden && <Text style={s.badge}>{t("admin.content.hidden")}</Text>}
              </View>
              <Text style={s.meta} numberOfLines={2}>{meta}</Text>
              {!!r.description && <Text style={s.desc} numberOfLines={2}>«{r.description}»</Text>}
            </View>
            {hidden ? (
              <Button label={t("admin.content.restore")} variant="secondary" style={s.action} onPress={() => setPending({ kind: "restore", item: it })} />
            ) : (
              <Button label={t("admin.content.hide")} variant="danger" style={s.action} onPress={() => setPending({ kind: "hide", item: it })} />
            )}
          </View>
        );
      })}
      <ImageViewing images={viewer ? [{ uri: viewer }] : []} imageIndex={0} visible={!!viewer} onRequestClose={() => setViewer(null)} />
      <ConfirmSheet
        visible={!!pending}
        title={pending?.kind === "hide" ? t("admin.content.hideTitle") : t("admin.content.restoreTitle")}
        body={pending?.kind === "hide" ? t("admin.content.hideBody") : t("admin.content.restoreBody")}
        confirmLabel={pending?.kind === "hide" ? t("admin.content.hide") : t("admin.content.restore")}
        cancelLabel={t("common.cancel")}
        destructive={pending?.kind === "hide"}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void act()}
      />
    </View>
  );
}

const s = StyleSheet.create({
  spinner: { marginTop: 24 },
  list: { gap: 10 },
  intro: { fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  card: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 16, padding: 10 },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0, gap: 2 },
  top: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1, fontSize: 15, fontWeight: "800", color: theme.colors.text },
  badge: { fontSize: 12, fontWeight: "800", color: theme.tone.error.fg, backgroundColor: theme.tone.error.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  meta: { fontSize: 12, fontWeight: "600", color: theme.colors.textSecondary },
  desc: { fontSize: 12, color: theme.colors.text },
  action: { minWidth: 92 },
});
