// app/pets.tsx
// T1.9GV: «Mine dyr». Pets registered in advance, as many as the owner has. «<navn> er savnet»
// fills in a lost case from the pet; the owner adds when and where.
import React, { useCallback, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useReportDraft } from "../src/contexts/ReportDraftContext";
import { colorName, itemName } from "../src/i18n/catalog";
import { useI18n } from "../src/i18n/I18nProvider";
import { canHaveChip, draftFromPet, draftHasContent, type Pet } from "../src/lib/petForm";
import { copyPetPhotos, fetchPet, fetchPets } from "../src/lib/pets";
import { userErrorMessage } from "../src/lib/userError";
import { requireAccount } from "../src/ui/AccountRequired";
import { InlineNotice } from "../src/ui/InlineNotice";
import { SkeletonList } from "../src/ui/Skeleton";
import { Button, ConfirmSheet, EmptyState, ScreenHeader } from "../src/ui/kit";
import { theme } from "../src/ui/theme";

function Screen() {
  const router = useRouter();
  const { language, t } = useI18n();
  const { draft, loading: draftLoading, reset, setField } = useReportDraft();
  const [pets, setPets] = useState<Pet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [replaceFor, setReplaceFor] = useState<Pet | null>(null);

  const load = useCallback(() => {
    let live = true;
    void fetchPets()
      .then((list) => {
        if (!live) return;
        setPets(list);
        setError(null);
      })
      .catch((e) => live && setError(userErrorMessage(e, t, "pets.loadError", "pets.load")));
    return () => {
      live = false;
    };
  }, [t]);
  useFocusEffect(load);

  const startCase = async (pet: Pet) => {
    setReplaceFor(null);
    if (startingId) return;
    setStartingId(pet.id);
    setError(null);
    try {
      // Read again: the photo links on a list that has been open for a while may have expired.
      const fresh = await fetchPet(pet.id);
      const images = await copyPetPhotos(fresh);
      await reset();
      for (const [key, value] of Object.entries(draftFromPet(fresh, images))) setField(key as any, value as any);
      router.push({
        pathname: "/(report)/register",
        params: { type: "LOST", fromPet: fresh.name, ...(images.length < fresh.photos.length ? { petPhotosMissing: "1" } : {}) },
      });
    } catch (e) {
      setError(userErrorMessage(e, t, "pets.startError", "pets.start"));
    } finally {
      setStartingId(null);
    }
  };

  const describe = (pet: Pet) =>
    [itemName(pet.species, language, "PETS"), pet.breed || (pet.color ? colorName(pet.color, language) : "")].filter(Boolean).join(" · ");

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title={t("pets.title")} onBack={() => router.back()} raised />
      {pets === null && !error ? (
        <SkeletonList rows={3} />
      ) : (
        <FlatList
          data={pets ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={s.list}
          ListHeaderComponent={
            <View style={s.header}>
              {!!error && <InlineNotice tone="error" title={error} actionLabel={t("errors.retry")} onAction={() => void load()} style={s.notice} />}
              {!!pets?.length && <Text style={s.intro}>{t("pets.intro")}</Text>}
            </View>
          }
          ListEmptyComponent={pets ? <EmptyState icon="paw-outline" title={t("pets.empty")} body={t("pets.intro")} /> : undefined}
          ListFooterComponent={pets ? <Button label={t("pets.add")} variant={pets.length ? "secondary" : "primary"} onPress={() => router.push("/pet-edit")} /> : undefined}
          renderItem={({ item }) => {
            const photo = item.photos.find((p) => p.url)?.url;
            return (
              <View style={s.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${describe(item)}`}
                  accessibilityHint={t("pets.edit")}
                  style={({ pressed }) => [s.row, pressed && s.pressed]}
                  onPress={() => router.push({ pathname: "/pet-edit", params: { id: item.id } })}
                >
                  {photo ? (
                    <Image source={{ uri: photo }} style={s.photo} />
                  ) : (
                    <View style={[s.photo, s.photoEmpty]}>
                      <Ionicons name="paw-outline" size={24} color={theme.tone.info.icon} />
                    </View>
                  )}
                  <View style={s.flex}>
                    <Text style={s.name}>{item.name}</Text>
                    <Text style={s.meta}>{describe(item)}</Text>
                    {canHaveChip(item.species) && (
                      <View style={s.chipRow}>
                        <Ionicons
                          name={item.chip_number ? "checkmark-circle" : "alert-circle-outline"}
                          size={16}
                          color={item.chip_number ? theme.tone.success.fg : theme.tone.warning.fg}
                        />
                        <Text style={[s.chipText, { color: item.chip_number ? theme.tone.success.fg : theme.tone.warning.fg }]}>
                          {t(item.chip_number ? "pets.chipYes" : "pets.chipNo")}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                </Pressable>
                <Button
                  label={t("pets.missing", { name: item.name })}
                  variant="danger"
                  busy={startingId === item.id}
                  disabled={draftLoading || (!!startingId && startingId !== item.id)}
                  onPress={() => (draftHasContent(draft) ? setReplaceFor(item) : void startCase(item))}
                />
              </View>
            );
          }}
        />
      )}
      <ConfirmSheet
        visible={!!replaceFor}
        title={t("pets.replace.title")}
        body={t("pets.replace.body")}
        confirmLabel={t("pets.replace.confirm")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => replaceFor && void startCase(replaceFor)}
        onCancel={() => setReplaceFor(null)}
      />
    </View>
  );
}

export default requireAccount(Screen);

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  flex: { flex: 1 },
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { gap: 10 },
  notice: { marginTop: 0 },
  intro: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.textSecondary },
  card: { gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  pressed: { opacity: 0.7 },
  photo: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#E5E7EB" },
  photoEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: theme.tone.info.bg },
  name: { fontSize: 17, fontWeight: "900", color: theme.colors.text },
  meta: { marginTop: 2, fontSize: 14, fontWeight: "600", color: theme.colors.textSecondary },
  chipRow: { marginTop: 4, flexDirection: "row", alignItems: "center", gap: 5 },
  chipText: { fontSize: 13, fontWeight: "700" },
});
