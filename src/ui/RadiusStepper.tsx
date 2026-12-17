// src/ui/RadiusStepper.tsx
// T1.9FC: one radius picker for saved alert areas and the search areas of a lost case: three quick
// picks and − / + from 100 m to 10 km. The circle on the map follows the value.
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { formatDistance } from "../i18n/formatters";
import { CIRCLE_SCALE, stepRadius, type RadiusScale } from "../lib/radiusSteps";
import type { TranslationKey } from "../i18n/locales/en";
import { theme } from "./theme";

type Props = {
  value: number;
  onChange: (meters: number) => void;
  /** T1.9FD: a place, a route's width or «where I am»; see radiusSteps. */
  scale?: RadiusScale;
  /** The hint under the stepper; null hides it. */
  hintKey?: TranslationKey | null;
};

export function RadiusStepper({ value, onChange, scale = CIRCLE_SCALE, hintKey = "radius.hint" }: Props) {
  const { min, max } = scale;
  const { t, language } = useI18n();
  const label = formatDistance(value, language, t);
  const canDown = value > min;
  const canUp = value < max;
  const down = () => canDown && onChange(stepRadius(value, -1, scale));
  const up = () => canUp && onChange(stepRadius(value, 1, scale));

  return (
    <View style={s.wrap}>
      <View style={s.quick}>
        {scale.quick.map((m) => {
          const on = value === m;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(m)}
              style={[s.chip, on && s.chipOn]}
            >
              <Text style={[s.chipText, on && s.chipTextOn]} maxFontSizeMultiplier={1.4}>
                {formatDistance(m, language, t)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("radius.smaller")}
          accessibilityState={{ disabled: !canDown }}
          disabled={!canDown}
          hitSlop={6}
          onPress={down}
          style={[s.round, !canDown && s.roundOff]}
        >
          <Ionicons name="remove" size={24} color={canDown ? theme.colors.unread : theme.colors.muted} />
        </Pressable>
        <View
          style={s.value}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("radius.value", { distance: label })}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === "increment" ? up() : down())}
        >
          <Text style={s.valueText} maxFontSizeMultiplier={1.4}>
            {label}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("radius.larger")}
          accessibilityState={{ disabled: !canUp }}
          disabled={!canUp}
          hitSlop={6}
          onPress={up}
          style={[s.round, !canUp && s.roundOff]}
        >
          <Ionicons name="add" size={24} color={canUp ? theme.colors.unread : theme.colors.muted} />
        </Pressable>
      </View>
      {!!hintKey && <Text style={s.hint}>{t(hintKey)}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  quick: { flexDirection: "row", gap: 8 },
  chip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    backgroundColor: theme.colors.chipBg,
    borderWidth: 1,
    borderColor: theme.colors.fieldBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 14, fontWeight: "800", color: "#334155" },
  chipTextOn: { color: "#FFFFFF" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.fieldBorder,
    backgroundColor: theme.colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  roundOff: { opacity: 0.5 },
  value: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.unread,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  valueText: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  hint: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: theme.colors.textSecondary },
});
