// src/ui/AddressSearch.tsx
// T1.9DX: an address field with suggestions while typing, for maps that had none (observation and
// «Sist sett»). Picking one moves the pin there.
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { theme } from "./theme";
import { useAddressSuggestions, type Near } from "../lib/addressSearch";

type Props = { near?: Near; onPick: (p: { latitude: number; longitude: number; label: string }) => void };

export function AddressSearch({ near, onPick }: Props) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(false);
  const { suggestions, loading, resolve } = useAddressSuggestions(query, language, near, picked);
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={(v) => {
            setPicked(false);
            setQuery(v);
          }}
          placeholder={t("report.map.search.address.or.place")}
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel={t("report.map.search.address.or.place")}
          autoCorrect={false}
          returnKeyType="search"
          style={s.input}
        />
        {loading ? <ActivityIndicator color={theme.colors.textSecondary} /> : null}
        {/* T1.9EH: clear the field in one tap. */}
        {query.length > 0 && !loading ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("report.map.search.clear")}
            hitSlop={10}
            onPress={() => {
              setPicked(false);
              setQuery("");
            }}
          >
            <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {suggestions.length > 0 && (
        <View style={s.list}>
          {suggestions.map((item) => (
            <Pressable
              key={item.id || item.label}
              accessibilityRole="button"
              style={s.item}
              onPress={async () => {
                const r = await resolve(item);
                if (!r || r.latitude == null || r.longitude == null) return;
                setPicked(true);
                setQuery(r.label);
                onPick({ latitude: Number(r.latitude), longitude: Number(r.longitude), label: r.label });
              }}
            >
              <Text style={s.main} numberOfLines={1}>{item.main || item.label}</Text>
              {item.secondary ? <Text style={s.secondary} numberOfLines={1}>{item.secondary}</Text> : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.fieldBorder, backgroundColor: theme.colors.inputBg },
  input: { flex: 1, fontSize: 16, color: theme.colors.text, paddingVertical: 10 },
  list: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, overflow: "hidden" },
  item: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: "center", borderTopWidth: 1, borderTopColor: theme.colors.divider },
  main: { fontSize: 15, fontWeight: "700", color: theme.colors.text },
  secondary: { fontSize: 13, color: theme.colors.textSecondary },
});
