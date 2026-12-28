// app/held-photos.tsx
// T1.9GM: admin review of photos the automatic check held back (Profil → Bilder holdt tilbake).
// «Slipp fri» shows the photo to others and tells the owner; «Behold skjult» leaves it hidden.
// Both take the photo off this list. Nothing here is needed for the check to work.
import React, { useCallback, useEffect, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ImageViewing from "react-native-image-viewing";
import { requireAccount } from "../src/ui/AccountRequired";
import { SkeletonList } from "../src/ui/Skeleton";
import { useI18n } from "../src/i18n/I18nProvider";
import { formatDateTimeCustom } from "../src/i18n/formatters";
import { Button, ConfirmSheet, EmptyState, ScreenHeader } from "../src/ui/kit";
import { InlineNotice } from "../src/ui/InlineNotice";
import { theme } from "../src/ui/theme";
import { animateNextLayout } from "../src/lib/haptics";
import { reportHandledError } from "../src/lib/sentry";
import { adminMfaNeeded } from "../src/lib/adminAccess";
import { caseTitle } from "../src/lib/caseDisplay";
import { decideHeldPhoto, fetchHeldPhotos, heldReasonKey, type HeldAction, type HeldPhoto } from "../src/lib/heldPhotosAdmin";

function Screen() {
  const router = useRouter();
  const { language, t } = useI18n();
  const [items, setItems] = useState<HeldPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRelease, setConfirmRelease] = useState<HeldPhoto | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        setItems(await fetchHeldPhotos());
      } catch (e) {
        if (adminMfaNeeded(e)) {
          router.replace({ pathname: "/admin-mfa", params: { next: "/held-photos" } });
          return;
        }
        reportHandledError(e, "admin.heldPhotos", String((e as any)?.code || ""));
        setError(t("heldPhotos.loadError"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t, router],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (item: HeldPhoto, action: HeldAction) => {
    setBusyId(item.id);
    setError(null);
    try {
      await decideHeldPhoto(item.id, action);
      animateNextLayout();
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (e) {
      reportHandledError(e, "admin.heldPhotos", String((e as any)?.code || ""));
      setError(t("heldPhotos.updateError"));
    } finally {
      setBusyId(null);
      setConfirmRelease(null);
    }
  };

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title={t("heldPhotos.title")} onBack={() => router.back()} raised />
      {loading ? (
        <SkeletonList rows={3} />
      ) : (
        <ScrollView
          contentContainerStyle={s.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} />}
        >
          <Text style={s.intro}>{t("heldPhotos.intro")}</Text>
          {!!error && <InlineNotice tone="warning" title={error} actionLabel={t("errors.retry")} onAction={() => void load()} />}
          {!error && items.length === 0 && <EmptyState icon="images-outline" title={t("heldPhotos.empty")} />}
          {items.map((item) => {
            const when = item.heldAt
              ? formatDateTimeCustom(new Date(item.heldAt), language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
              : "";
            const kind = t(item.report.type === "FOUND" ? "admin.content.found" : "admin.content.lost");
            return (
              <View key={item.id} style={s.card}>
                <View style={s.row}>
                  {item.photoUrl ? (
                    <Pressable
                      accessibilityRole="imagebutton"
                      accessibilityLabel={t("heldPhotos.openPhoto")}
                      onPress={() => setViewer(item.photoUrl)}
                    >
                      <Image source={{ uri: item.photoUrl }} style={s.thumb} />
                    </Pressable>
                  ) : (
                    <View style={[s.thumb, s.thumbEmpty]}>
                      <Ionicons name="image-outline" size={22} color={theme.colors.textSecondary} />
                    </View>
                  )}
                  <View style={s.body}>
                    <Text style={[s.badge, item.reason === "PERSON" || item.reason === "OTHER" ? s.badgeWarn : s.badgeBad]}>
                      {t(heldReasonKey(item.reason))}
                    </Text>
                    <Text style={s.title} numberOfLines={1}>
                      {kind} · {caseTitle(item.report as any, language)}
                    </Text>
                    {!!when && <Text style={s.meta}>{when}</Text>}
                  </View>
                </View>
                <View style={s.actions}>
                  <Button
                    label={t("heldPhotos.keep")}
                    variant="neutral"
                    busy={busyId === item.id && !confirmRelease}
                    onPress={() => void decide(item, "KEEP")}
                    style={s.flex1}
                  />
                  <Button label={t("heldPhotos.release")} onPress={() => setConfirmRelease(item)} style={s.flex1} />
                </View>
              </View>
            );
          })}
          {items.length > 0 && <Text style={s.hint}>{t("heldPhotos.tapHint")}</Text>}
        </ScrollView>
      )}
      <ImageViewing images={viewer ? [{ uri: viewer }] : []} imageIndex={0} visible={!!viewer} onRequestClose={() => setViewer(null)} />
      <ConfirmSheet
        visible={!!confirmRelease}
        title={t("heldPhotos.releaseTitle")}
        body={t("heldPhotos.releaseBody")}
        confirmLabel={t("heldPhotos.release")}
        cancelLabel={t("common.cancel")}
        busy={!!confirmRelease && busyId === confirmRelease.id}
        onCancel={() => setConfirmRelease(null)}
        onConfirm={() => confirmRelease && void decide(confirmRelease, "RELEASE")}
      />
    </View>
  );
}

export default requireAccount(Screen);

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  intro: { fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  hint: { fontSize: 12, fontWeight: "600", color: theme.colors.textSecondary },
  card: { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 16, padding: 12, gap: 10 },
  row: { flexDirection: "row", gap: 12 },
  thumb: { width: 84, height: 84, borderRadius: 12, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0, gap: 4, justifyContent: "center" },
  badge: { alignSelf: "flex-start", fontSize: 12, fontWeight: "800", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  badgeWarn: { color: theme.tone.warning.fg, backgroundColor: theme.tone.warning.bg },
  badgeBad: { color: theme.tone.error.fg, backgroundColor: theme.tone.error.bg },
  title: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  meta: { fontSize: 12, fontWeight: "600", color: theme.colors.textSecondary },
  actions: { flexDirection: "row", gap: 8 },
  flex1: { flex: 1 },
});
