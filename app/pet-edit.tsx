// app/pet-edit.tsx
// T1.9GV: one pet in «Mine dyr»: new (no id) or edit (?id=...). Photos are uploaded and removed on
// «Lagre». If something fails halfway, what was saved stays saved and the next try goes on from there.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colorName, itemName } from "../src/i18n/catalog";
import { useI18n } from "../src/i18n/I18nProvider";
import type { TranslationKey } from "../src/i18n/locales/en";
import { haptic } from "../src/lib/haptics";
import { captureOneImage, pickOneImage } from "../src/lib/images";
import { EMPTY_PET_FORM, MAX_PET_PHOTOS, PET_LIMITS, PET_SPECIES, canHaveChip, formFromPet, petFormError, type PetForm, type PetPhoto } from "../src/lib/petForm";
import { addPetPhoto, createPet, deletePet, fetchPet, removePetPhoto, updatePet } from "../src/lib/pets";
import { userErrorMessage } from "../src/lib/userError";
import { requireAccount } from "../src/ui/AccountRequired";
import { InlineNotice } from "../src/ui/InlineNotice";
import { ALL_COLOR_KEYS, COLOR_SWATCHES, COMMON_COLOR_KEYS, nextColors } from "../src/ui/colorSwatches";
import { Button, ConfirmSheet, ScreenHeader } from "../src/ui/kit";
import { theme } from "../src/ui/theme";

function Screen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { language, t } = useI18n();
  // Set after the first save, so a second try after a failed photo does not make the pet twice.
  const idRef = useRef<string | null>(typeof params.id === "string" && params.id ? params.id : null);
  const isNew = !params.id;

  const [form, setForm] = useState<PetForm>(EMPTY_PET_FORM);
  const [stored, setStored] = useState<PetPhoto[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [allColors, setAllColors] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"leave" | "delete" | null>(null);

  const load = useCallback(async () => {
    if (!params.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const pet = await fetchPet(params.id);
      setForm(formFromPet(pet));
      setStored(pet.photos);
    } catch (e) {
      setLoadError(userErrorMessage(e, t, "pets.loadError", "pets.edit.load"));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<PetForm>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const busy = saving || deleting;
  const leave = useCallback(() => {
    if (busy) return;
    if (dirty) setSheet("leave");
    else router.back();
  }, [busy, dirty, router]);
  // Android back asks too. On iOS the swipe back is off while there is something to lose.
  useEffect(() => {
    if (!dirty && !busy) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [dirty, busy, leave]);

  const kept = stored.filter((p) => !removed.includes(p.path));
  const canAddPhoto = kept.length + added.length < MAX_PET_PHOTOS;
  const addPhoto = async (camera: boolean) => {
    if (busy) return;
    try {
      const uri = camera ? await captureOneImage() : await pickOneImage();
      if (!uri) return;
      setAdded((list) => [...list, uri]);
      setDirty(true);
    } catch (e) {
      setError(userErrorMessage(e, t, "pets.photoError", "pets.photo"));
    }
  };

  const save = async () => {
    if (busy) return;
    const problem = petFormError(form);
    if (problem) {
      haptic.warning();
      setError(t(problem));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (idRef.current) await updatePet(idRef.current, form);
      else idRef.current = (await createPet(form)).id;
      const id = idRef.current;
      for (const path of removed) {
        const pet = await removePetPhoto(id, path);
        setStored(pet.photos);
        setRemoved((list) => list.filter((p) => p !== path));
      }
      for (const uri of added) {
        const pet = await addPetPhoto(id, uri);
        setStored(pet.photos);
        setAdded((list) => list.filter((u) => u !== uri));
      }
      haptic.success();
      router.back();
    } catch (e) {
      haptic.warning();
      setError(userErrorMessage(e, t, "pets.saveError", "pets.save"));
      setSaving(false);
    }
  };

  const remove = async () => {
    const id = idRef.current;
    if (!id || busy) return;
    setDeleting(true);
    setError(null);
    try {
      await deletePet(id);
      router.back();
    } catch (e) {
      setSheet(null);
      setError(userErrorMessage(e, t, "pets.deleteError", "pets.delete"));
      setDeleting(false);
    }
  };

  const swatches = allColors
    ? ALL_COLOR_KEYS
    : [...new Set([...[form.color, form.secondaryColor].filter(Boolean), ...COMMON_COLOR_KEYS])];

  const removeButton = (onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={t("register.what.removePhoto")} disabled={busy} style={s.photoRemove} hitSlop={8} onPress={onPress}>
      <Ionicons name="close" size={16} color="#FFFFFF" />
    </Pressable>
  );

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !dirty && !busy }} />
      <ScreenHeader title={isNew ? t("pets.add") : form.name || t("pets.edit")} onBack={leave} raised />
      {loading ? (
        <ActivityIndicator style={s.loading} color={theme.colors.primary} />
      ) : loadError ? (
        <View style={s.content}>
          <InlineNotice tone="error" title={loadError} actionLabel={t("errors.retry")} onAction={() => void load()} style={s.notice} />
        </View>
      ) : (
        <KeyboardAvoidingView style={s.flex} behavior={Platform.select({ ios: "padding", android: undefined })}>
          <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            <View style={s.card}>
              <Text style={s.label}>{t("pets.form.photos")}</Text>
              <View style={s.photos}>
                {kept.map((p) => (
                  <View key={p.path}>
                    {p.url ? <Image source={{ uri: p.url }} style={s.photo} /> : <View style={s.photo} />}
                    {removeButton(() => {
                      setRemoved((list) => [...list, p.path]);
                      setDirty(true);
                    })}
                  </View>
                ))}
                {added.map((uri) => (
                  <View key={uri}>
                    <Image source={{ uri }} style={s.photo} />
                    {removeButton(() => setAdded((list) => list.filter((u) => u !== uri)))}
                  </View>
                ))}
                {canAddPhoto &&
                  ([
                    [true, "camera-outline", "register.what.camera"],
                    [false, "images-outline", "register.what.album"],
                  ] as const).map(([camera, icon, label]) => (
                    <Pressable key={icon} accessibilityRole="button" disabled={busy} style={s.photoAdd} onPress={() => void addPhoto(camera)}>
                      <Ionicons name={icon} size={22} color={theme.colors.text} />
                      <Text style={s.photoAddText} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                        {t(label)}
                      </Text>
                    </Pressable>
                  ))}
              </View>
              <Text style={s.help}>{t("pets.form.photosHelp")}</Text>
            </View>

            <View style={s.card}>
              <Text style={s.label}>{t("pets.form.species")}</Text>
              <View style={s.chips}>
                {PET_SPECIES.map((key) => {
                  const on = form.species === key;
                  return (
                    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]} onPress={() => set({ species: key })}>
                      <Text style={[s.chipText, on && s.chipTextOn]}>{itemName(key, language, "PETS")}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={s.label}>{t("register.pet.name")}</Text>
              <TextInput accessibilityLabel={t("register.pet.name")} value={form.name} onChangeText={(name) => set({ name })} autoCorrect={false} spellCheck={false} autoCapitalize="words" maxLength={PET_LIMITS.name} style={s.input} />
              <Text style={s.label}>{t("pets.form.breed")}</Text>
              <TextInput accessibilityLabel={t("pets.form.breed")} value={form.breed} onChangeText={(breed) => set({ breed })} autoCorrect={false} spellCheck={false} maxLength={PET_LIMITS.breed} style={s.input} />
            </View>

            <View style={s.card}>
              <Text style={s.label}>{t("pets.form.color")}</Text>
              <View style={s.swatches}>
                {swatches.map((key) => {
                  const sw = COLOR_SWATCHES[key];
                  const order = key === form.color ? 1 : key === form.secondaryColor ? 2 : 0;
                  const name = colorName(key, language);
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityState={{ selected: order > 0 }}
                      accessibilityLabel={order === 1 ? t("register.details.mainColor", { color: name }) : order === 2 ? t("register.details.secondColor", { color: name }) : name}
                      style={[s.swatch, { backgroundColor: sw?.fill || "#F1F5F9" }, order > 0 && s.swatchOn]}
                      onPress={() => {
                        const next = nextColors(form.color, form.secondaryColor, key);
                        set({ color: next.color, secondaryColor: next.colorSecondary });
                      }}
                    >
                      {order > 0 ? (
                        <Text style={[s.swatchText, { color: sw?.dark ? "#FFFFFF" : theme.colors.text }]}>{order}</Text>
                      ) : sw?.icon ? (
                        <Ionicons name={sw.icon} size={18} color={theme.colors.textSecondary} />
                      ) : null}
                    </Pressable>
                  );
                })}
                {!allColors && (
                  <Pressable accessibilityRole="button" style={[s.swatch, s.swatchMore]} onPress={() => setAllColors(true)}>
                    <Text style={s.swatchMoreText}>{t("register.details.moreColors")}</Text>
                  </Pressable>
                )}
              </View>
              <Text style={s.help}>{t("register.details.colorHelp")}</Text>
              <Text style={s.label}>{t("register.details.description")}</Text>
              <TextInput accessibilityLabel={t("register.details.description")} value={form.description} onChangeText={(description) => set({ description })} multiline textAlignVertical="top" maxLength={PET_LIMITS.description} placeholder={t("pets.form.descriptionPlaceholder")} placeholderTextColor="#5E6B7F" style={[s.input, s.textarea]} />
            </View>

            <View style={s.card}>
              <Text style={s.label}>{t("register.pet.temperamentTitle")}</Text>
              {(["SHY", "CALM"] as const).map((value) => {
                const on = form.temperament === value;
                return (
                  <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[s.option, on && s.optionOn]} onPress={() => set({ temperament: on ? "" : value })}>
                    <View style={[s.radio, on && s.radioOn]} />
                    <Text style={s.optionText}>{t(`register.pet.${value}` as TranslationKey)}</Text>
                  </Pressable>
                );
              })}
            </View>

            {canHaveChip(form.species) && (
              <View style={s.card}>
                <Text style={s.label}>{t("pets.form.chip")}</Text>
                <TextInput accessibilityLabel={t("pets.form.chip")} value={form.chip} onChangeText={(chip) => set({ chip })} autoCapitalize="characters" autoCorrect={false} maxLength={PET_LIMITS.chip} style={s.input} />
                <View style={s.hintRow}>
                  <Ionicons name="lock-closed-outline" size={18} color="#1D4ED8" />
                  <Text style={s.hintText}>{t("register.identifier.privacy")}</Text>
                </View>
                <Text style={s.help}>{t("pets.form.chipReminder")}</Text>
              </View>
            )}

            {!isNew && <Button label={t("pets.delete")} variant="neutral" disabled={busy} onPress={() => setSheet("delete")} />}
          </ScrollView>
          <View style={s.bottom}>
            {!!error && <InlineNotice tone="error" title={error} style={s.notice} />}
            <Button label={t("pets.save")} onPress={() => void save()} busy={saving} disabled={deleting} />
          </View>
        </KeyboardAvoidingView>
      )}
      <ConfirmSheet
        visible={sheet === "leave"}
        title={t("pets.leave.title")}
        confirmLabel={t("pets.leave.confirm")}
        cancelLabel={t("pets.leave.stay")}
        onConfirm={() => {
          setSheet(null);
          router.back();
        }}
        onCancel={() => setSheet(null)}
      />
      <ConfirmSheet
        visible={sheet === "delete"}
        title={t("pets.deleteSheet.title", { name: form.name })}
        body={t("pets.deleteSheet.body")}
        confirmLabel={t("pets.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        busy={deleting}
        onConfirm={() => void remove()}
        onCancel={() => setSheet(null)}
      />
    </View>
  );
}

export default requireAccount(Screen);

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  flex: { flex: 1 },
  loading: { marginTop: 40 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  notice: { marginTop: 0 },
  card: { gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  label: { fontSize: 14, fontWeight: "800", color: theme.colors.text },
  help: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: theme.colors.textSecondary },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.fieldBorder,
    backgroundColor: theme.colors.card,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
  },
  textarea: { minHeight: 88, paddingTop: 12 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photo: { width: 84, height: 84, borderRadius: 14, backgroundColor: "#E5E7EB" },
  photoRemove: { position: "absolute", top: -6, right: -6, width: 28, height: 28, borderRadius: 999, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  photoAdd: { width: 84, height: 84, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: "#94A3B8", backgroundColor: theme.colors.bg, alignItems: "center", justifyContent: "center", gap: 4 },
  photoAddText: { width: "100%", paddingHorizontal: 4, textAlign: "center", fontSize: 12, fontWeight: "800", color: theme.colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.fieldBorder, backgroundColor: theme.colors.card, justifyContent: "center" },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 14, fontWeight: "800", color: theme.colors.text },
  chipTextOn: { color: "#FFFFFF" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: { width: 46, height: 46, borderRadius: 14, borderWidth: 1, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  swatchOn: { borderWidth: 3, borderColor: "#2563EB" },
  swatchText: { fontSize: 14, fontWeight: "900" },
  swatchMore: { width: 98, backgroundColor: theme.colors.card },
  swatchMoreText: { fontSize: 13, fontWeight: "800", color: theme.colors.text },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border },
  optionOn: { borderWidth: 2, borderColor: theme.colors.primary, backgroundColor: theme.colors.bg },
  optionText: { flex: 1, fontSize: 15, fontWeight: "800", color: theme.colors.text },
  radio: { width: 22, height: 22, borderRadius: 999, borderWidth: 2, borderColor: "#94A3B8" },
  radioOn: { borderWidth: 7, borderColor: theme.colors.primary },
  hintRow: { flexDirection: "row", gap: 8, alignItems: "flex-start", padding: 12, borderRadius: 12, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE" },
  hintText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: "#1E3A8A" },
  bottom: { padding: 16, paddingBottom: 28, gap: 8, backgroundColor: theme.colors.card, borderTopWidth: 1, borderTopColor: theme.colors.border },
});
