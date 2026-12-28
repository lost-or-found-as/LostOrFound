// app/faq.tsx
// T1.9CV: «Ofte stilte spørsmål» (Profile → FAQ). Topics as chips at the top, one question open
// at a time, and a way to write to us at the bottom. Open to guests too; all texts are in the
// locale files (faq.*), the same answers as on lostorfound.app.
import React, { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../src/ui/theme";
import { useI18n } from "../src/i18n/I18nProvider";
import type { TranslationKey } from "../src/i18n/locales/en";
import { Button, ScreenHeader } from "../src/ui/kit";

const SUPPORT_EMAIL = "support@lostorfound.app";

type Section = { id: string; chip: TranslationKey; title: TranslationKey; items: { id: string; q: TranslationKey; a: TranslationKey }[] };

const SECTIONS: Section[] = [
  {
    id: "about",
    chip: "faq.about.chip",
    title: "faq.about.title",
    items: [
      { id: "what", q: "faq.about.what.q", a: "faq.about.what.a" },
      { id: "cost", q: "faq.about.cost.q", a: "faq.about.cost.a" },
      { id: "who", q: "faq.about.who.q", a: "faq.about.who.a" },
      { id: "where", q: "faq.about.where.q", a: "faq.about.where.a" },
    ],
  },
  {
    id: "found",
    chip: "faq.found.chip",
    title: "faq.found.title",
    items: [
      { id: "how", q: "faq.found.how.q", a: "faq.found.how.a" },
      { id: "account", q: "faq.found.account.q", a: "faq.found.account.a" },
      { id: "keep", q: "faq.found.keep.q", a: "faq.found.keep.a" },
      { id: "photo", q: "faq.found.photo.q", a: "faq.found.photo.a" },
      { id: "wrong", q: "faq.found.wrong.q", a: "faq.found.wrong.a" },
      // T1.9GP: a photo only the owner sees.
      { id: "held", q: "faq.found.held.q", a: "faq.found.held.a" },
    ],
  },
  {
    id: "lost",
    chip: "faq.lost.chip",
    title: "faq.lost.title",
    items: [
      { id: "how", q: "faq.lost.how.q", a: "faq.lost.how.a" },
      { id: "account", q: "faq.lost.account.q", a: "faq.lost.account.a" },
      { id: "duration", q: "faq.lost.duration.q", a: "faq.lost.duration.a" },
      { id: "pet", q: "faq.lost.pet.q", a: "faq.lost.pet.a" },
      { id: "lock", q: "faq.lost.lock.q", a: "faq.lost.lock.a" },
      { id: "area", q: "faq.lost.area.q", a: "faq.lost.area.a" },
    ],
  },
  {
    id: "matches",
    chip: "faq.matches.chip",
    title: "faq.matches.title",
    items: [
      { id: "how", q: "faq.matches.how.q", a: "faq.matches.how.a" },
      { id: "got", q: "faq.matches.got.q", a: "faq.matches.got.a" },
      // T1.9GP: the control question in «Trygg overlevering».
      { id: "owner", q: "faq.matches.owner.q", a: "faq.matches.owner.a" },
      { id: "back", q: "faq.matches.back.q", a: "faq.matches.back.a" },
      { id: "identity", q: "faq.matches.identity.q", a: "faq.matches.identity.a" },
      { id: "solved", q: "faq.matches.solved.q", a: "faq.matches.solved.a" },
      { id: "report", q: "faq.matches.report.q", a: "faq.matches.report.a" },
    ],
  },
  {
    id: "price",
    chip: "faq.price.chip",
    title: "faq.price.title",
    items: [
      { id: "reward", q: "faq.price.reward.q", a: "faq.price.reward.a" },
      { id: "bonus", q: "faq.price.bonus.q", a: "faq.price.bonus.a" },
      { id: "levels", q: "faq.price.levels.q", a: "faq.price.levels.a" },
      { id: "services", q: "faq.price.services.q", a: "faq.price.services.a" },
    ],
  },
  {
    id: "privacy",
    chip: "faq.privacy.chip",
    title: "faq.privacy.title",
    items: [
      { id: "who", q: "faq.privacy.who.q", a: "faq.privacy.who.a" },
      { id: "data", q: "faq.privacy.data.q", a: "faq.privacy.data.a" },
      { id: "abuse", q: "faq.privacy.abuse.q", a: "faq.privacy.abuse.a" },
      { id: "stolen", q: "faq.privacy.stolen.q", a: "faq.privacy.stolen.a" },
    ],
  },
  {
    id: "account",
    chip: "faq.account.chip",
    title: "faq.account.title",
    items: [
      { id: "create", q: "faq.account.create.q", a: "faq.account.create.a" },
      { id: "push", q: "faq.account.push.q", a: "faq.account.push.a" },
      { id: "text", q: "faq.account.text.q", a: "faq.account.text.a" },
      { id: "delete", q: "faq.account.delete.q", a: "faq.account.delete.a" },
    ],
  },
];

export default function FaqScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const [sectionId, setSectionId] = useState(SECTIONS[0].id);
  const [openId, setOpenId] = useState<string | null>(SECTIONS[0].items[0].id);
  const section = SECTIONS.find((x) => x.id === sectionId) ?? SECTIONS[0];

  const pick = (id: string) => {
    setSectionId(id);
    setOpenId(null);
  };

  return (
    <View style={s.safe}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title={t("faq.title")} onBack={() => router.back()} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={s.chipRow}>
        {SECTIONS.map((x) => {
          const on = x.id === section.id;
          return (
            <Pressable
              key={x.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[s.chip, on && s.chipOn]}
              onPress={() => pick(x.id)}
            >
              <Text style={[s.chipText, on && s.chipTextOn]}>{t(x.chip)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          {t(section.title)}
        </Text>
        <View style={s.list}>
          {section.items.map((item, i) => {
            const open = openId === item.id;
            return (
              <View key={item.id} style={[s.item, i > 0 && s.itemBorder]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  style={s.question}
                  onPress={() => setOpenId(open ? null : item.id)}
                >
                  <Text style={[s.questionText, open && s.questionOpen]}>{t(item.q)}</Text>
                  <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textSecondary} />
                </Pressable>
                {open && <Text style={s.answer}>{t(item.a)}</Text>}
              </View>
            );
          })}
        </View>

        <View style={s.more}>
          <Text style={s.moreTitle}>{t("faq.more.title")}</Text>
          <Text style={s.moreBody}>
            {t("faq.more.body")}{" "}
            <Text style={s.link} accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
              {SUPPORT_EMAIL}
            </Text>
            .
          </Text>
          <Button label={t("faq.more.button")} onPress={() => router.push("/feedback")} />
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  chipRow: { flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: theme.colors.fieldBorder, backgroundColor: theme.colors.card, justifyContent: "center" },
  chipOn: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  chipText: { fontSize: 15, fontWeight: "700", color: theme.colors.text },
  chipTextOn: { color: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 48, gap: 14 },
  sectionTitle: { fontSize: 13, fontWeight: "900", letterSpacing: 0.4, color: theme.colors.textSecondary, textTransform: "uppercase" },
  list: { borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, overflow: "hidden" },
  item: { paddingHorizontal: 16 },
  itemBorder: { borderTopWidth: 1, borderTopColor: theme.colors.divider },
  question: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  questionText: { flex: 1, fontSize: 16, fontWeight: "800", color: theme.colors.text },
  questionOpen: { color: theme.colors.brand },
  answer: { fontSize: 15, lineHeight: 22, fontWeight: "500", color: theme.colors.textSecondary, paddingBottom: 14 },
  more: { gap: 8, padding: 16, borderRadius: 16, backgroundColor: theme.colors.brandSoft },
  moreTitle: { fontSize: 16, fontWeight: "900", color: theme.colors.text },
  moreBody: { fontSize: 15, lineHeight: 21, color: theme.colors.textSecondary },
  link: { color: theme.colors.brand, fontWeight: "700", textDecorationLine: "underline" },
});
