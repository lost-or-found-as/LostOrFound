// src/ui/PublicReadyGate.tsx
// T1.9ER: shown above the buy button for an area alert or nearby visibility. Every photo must have passed
// the check, and the public text too, before anything is bought: while a photo is being checked
// the button waits; a held photo can be replaced or left out; a stopped text is corrected in the
// edit form. The lock note says what cannot change once the alert has gone out.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import type { TranslationKey } from "../i18n/locales/en";
import { fetchPublicCheck, type PublicCheck } from "../lib/reportCommerce";
import { captureOneImage, pickOneImage, removeReportImage, uploadReportImage } from "../lib/images";
import { userErrorMessage } from "../lib/userError";
import { Button } from "./kit";
import { InlineNotice } from "./InlineNotice";
import { theme } from "./theme";

const POLL_MS = 3000;
const POLL_LIMIT = 40; // about two minutes, then the owner can try again

export function PublicReadyGate({ reportId, onReadyChange }: { reportId: string; onReadyChange: (ready: boolean) => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [check, setCheck] = useState<PublicCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const polls = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (withText: boolean) => {
      if (timer.current) clearTimeout(timer.current);
      try {
        const next = await fetchPublicCheck(reportId, withText);
        setCheck((prev) => (withText || !prev ? next : { ...next, text: prev.text, ready: next.ready && (prev.text ? prev.text.ok : true) }));
        setError(null);
        if (next.photos.pending.length && polls.current < POLL_LIMIT) {
          polls.current += 1;
          timer.current = setTimeout(() => void load(false), POLL_MS);
        }
      } catch (e) {
        setError(userErrorMessage(e, t, "errors.generic", "public.check"));
      }
    },
    [reportId, t],
  );

  // Checked again each time the screen comes back (for example after correcting the text).
  useFocusEffect(
    useCallback(() => {
      polls.current = 0;
      void load(true);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }, [load]),
  );

  const textOk = check?.text ? check.text.ok : true;
  const ready = !!check && !check.photos.pending.length && !check.photos.held.length && textOk;
  useEffect(() => onReadyChange(ready), [ready, onReadyChange]);

  const replace = async (path: string, fromCamera: boolean) => {
    const uri = fromCamera ? await captureOneImage() : await pickOneImage();
    if (!uri) return;
    setBusy(path);
    try {
      await uploadReportImage(reportId, uri, 0);
      await removeReportImage(reportId, path);
      polls.current = 0;
      await load(false);
    } catch (e) {
      setError(userErrorMessage(e, t, "errors.generic", "public.replace"));
    } finally {
      setBusy(null);
    }
  };
  const leaveOut = async (path: string) => {
    setBusy(path);
    try {
      await removeReportImage(reportId, path);
      await load(false);
    } catch (e) {
      setError(userErrorMessage(e, t, "errors.generic", "public.remove"));
    } finally {
      setBusy(null);
    }
  };

  if (!check && !error) {
    return (
      <View style={[s.box, s.info]}>
        <ActivityIndicator color={theme.colors.primary} />
        <Text style={s.title}>{t("publicGate.checking")}</Text>
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      {!!error && <InlineNotice tone="error" title={error} actionLabel={t("errors.retry")} onAction={() => void load(true)} />}

      {!!check?.photos.pending.length && (
        <View style={[s.box, s.info]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={theme.colors.primary} />
          <View style={s.flex}>
            <Text style={s.title}>{t("publicGate.pendingTitle")}</Text>
            <Text style={s.body}>{t("publicGate.pendingBody")}</Text>
          </View>
        </View>
      )}

      {check?.photos.held.map((h) => (
        <View key={h.path} style={[s.box, s.warn, s.column]}>
          <View style={s.row}>
            {h.url ? <Image source={{ uri: h.url }} style={s.thumb} accessibilityIgnoresInvertColors /> : <View style={[s.thumb, s.thumbEmpty]} />}
            <View style={s.flex}>
              <Text style={s.title}>{t("publicGate.heldTitle")}</Text>
              <Text style={s.body}>{t(`publicGate.heldReason.${["PERSON", "NUDITY", "DOCUMENT", "VIOLENCE"].includes(h.reason) ? h.reason : "OTHER"}` as TranslationKey)}</Text>
            </View>
          </View>
          {busy === h.path ? (
            <ActivityIndicator color={theme.colors.primary} />
          ) : (
            <>
              <View style={s.row}>
                <Button label={t("publicGate.replace")} style={s.flex} onPress={() => void replace(h.path, false)} />
                <Button label={t("publicGate.leaveOut")} variant="neutral" style={s.flex} onPress={() => void leaveOut(h.path)} />
              </View>
              <Button label={t("publicGate.takePhoto")} variant="secondary" onPress={() => void replace(h.path, true)} />
            </>
          )}
          <Text style={s.small}>{t("publicGate.nothingPaid")}</Text>
        </View>
      ))}

      {!!check?.text && !check.text.ok && (
        <View style={[s.box, s.warn, s.column]}>
          <Text style={s.title}>{t("publicGate.textTitle")}</Text>
          {[...new Set(check.text.reasons)].map((r) => (
            <Text key={r} style={s.body}>
              • {t(`publicGate.textReason.${["PHONE", "EMAIL", "NAMED_PERSON", "HARASSMENT", "HATE", "SEXUAL", "OBSCENE", "SPAM"].includes(r) ? r : "OTHER"}` as TranslationKey)}
            </Text>
          ))}
          <Button label={t("publicGate.fixText")} onPress={() => router.push({ pathname: "/(report)/register", params: { editReportId: reportId } })} />
        </View>
      )}

      {ready && (
        <>
          <View style={[s.box, s.ok]}>
            <Ionicons name="checkmark-circle" size={22} color="#15803D" />
            <Text style={s.title}>{t("publicGate.ready")}</Text>
          </View>
          <View style={[s.box, s.lock]}>
            <Ionicons name="lock-closed-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={[s.body, s.flex]}>{t("publicGate.lockNote")}</Text>
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  box: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, borderWidth: 1, padding: 12 },
  column: { flexDirection: "column", alignItems: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  info: { backgroundColor: "#EFF6FF", borderColor: "#BFDBFE" },
  warn: { backgroundColor: "#FFF7ED", borderColor: "#FDBA74" },
  ok: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" },
  lock: { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
  title: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  body: { fontSize: 14, lineHeight: 20, color: theme.colors.text },
  small: { fontSize: 13, color: theme.colors.textSecondary },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: "#FECACA" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
});
