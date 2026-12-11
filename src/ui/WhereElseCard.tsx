// src/ui/WhereElseCard.tsx
// T1.9DK: «Hvor ellers bør du lete?» – places worth asking, fitted to the item and the country.
import React from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Localization from "expo-localization";
import { useI18n } from "../i18n/I18nProvider";
import type { TranslationKey } from "../i18n/locales/en";
import { theme } from "./theme";
import { whereElseItems } from "../lib/whereElse";

type Props = { subcategoryKey: string | null; lat: number | null; lng: number | null };

export function WhereElseCard({ subcategoryKey, lat, lng }: Props) {
  const { t } = useI18n();
  const items = whereElseItems({ regionCode: Localization.getLocales()[0]?.regionCode ?? null, subcategoryKey, lat, lng });
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Ionicons name="compass-outline" size={20} color={theme.colors.brand} />
        <Text style={s.title} accessibilityRole="header">
          {t("whereElse.title")}
        </Text>
      </View>
      {items.map((item, i) => {
        const body = (
          <>
            <View style={s.texts}>
              <Text style={s.itemTitle}>{t(item.title as TranslationKey)}</Text>
              <Text style={s.itemBody}>{t(item.body as TranslationKey)}</Text>
            </View>
            {item.url && <Ionicons name="open-outline" size={18} color={theme.colors.textSecondary} />}
          </>
        );
        const style = [s.row, i > 0 && s.rowLine];
        return item.url ? (
          <Pressable
            key={item.id}
            accessibilityRole="link"
            accessibilityHint={t("whereElse.opensWeb")}
            onPress={() => void Linking.openURL(item.url!).catch(() => {})}
            style={({ pressed }) => [...style, pressed && s.pressed]}
          >
            {body}
          </Pressable>
        ) : (
          <View key={item.id} style={style}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 4, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: "900", color: theme.colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, minHeight: 44 },
  rowLine: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  pressed: { opacity: 0.6 },
  texts: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  itemBody: { fontSize: 14, lineHeight: 19, color: theme.colors.textSecondary },
});
