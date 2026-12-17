// src/ui/AreaAlertWhy.tsx
// T1.9FE: why an area alert with several places reached you. The address on the case is where the
// owner registered it, which can be far away (tester 17.12: Hønefoss, while one of the places was
// in Oslo). A line names your area that was reached, and a small map shows every place, the one
// that reached you in orange. The places are rounded (about 1 km) by the server.
import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "../i18n/I18nProvider";
import { APP_MAP_TYPE } from "../lib/mapStyle";
import { theme } from "./theme";

type Point = { latitude: number; longitude: number };
export type AreaAlertWhyData = {
  places: { index: number; center: Point; radiusM: number; hit: boolean }[];
  area: { name: string | null; sourceType: string | null; circle: (Point & { radiusM: number }) | null } | null;
};

const ORANGE = "#F59E0B";
const GREY = "#64748B";
const BLUE = "#2563EB";

function regionFor(circles: { center: Point; radiusM: number }[]) {
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const c of circles) {
    const dLat = c.radiusM / 111_320;
    const dLng = c.radiusM / (111_320 * Math.max(0.2, Math.cos((c.center.latitude * Math.PI) / 180)));
    minLat = Math.min(minLat, c.center.latitude - dLat);
    maxLat = Math.max(maxLat, c.center.latitude + dLat);
    minLng = Math.min(minLng, c.center.longitude - dLng);
    maxLng = Math.max(maxLng, c.center.longitude + dLng);
  }
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.3),
    longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.3),
  };
}

export function AreaAlertWhy({ why }: { why: AreaAlertWhyData | null | undefined }) {
  const { t } = useI18n();
  const places = Array.isArray(why?.places) ? why!.places : [];
  const area = why?.area || null;
  const region = useMemo(
    () => regionFor([...places.map((p) => ({ center: p.center, radiusM: p.radiusM })), ...(area?.circle ? [{ center: area.circle, radiusM: area.circle.radiusM }] : [])]),
    [places, area],
  );
  // One place: the address is the place, nothing to explain.
  if (places.length < 2) return null;

  const line = !area
    ? null
    : area.sourceType === "CURRENT_LOCATION"
      ? t("areaAlert.why.hitHere")
      : t("areaAlert.why.hitArea", { name: area.name || t("alertAreas.area") });

  return (
    <View style={s.card}>
      {!!line && (
        <View style={s.line}>
          <Ionicons name="location-outline" size={20} color={theme.tone.info.icon} />
          <Text style={s.lineText}>{line}</Text>
        </View>
      )}
      <View style={s.mapBox} accessible accessibilityLabel={t("areaAlert.why.mapLabel")}>
        <MapView userInterfaceStyle="light" mapType={APP_MAP_TYPE}
          style={StyleSheet.absoluteFill}
          initialRegion={region}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
        >
          {!!area?.circle && (
            <Circle center={area.circle} radius={area.circle.radiusM} strokeColor={BLUE} strokeWidth={2} fillColor="rgba(37,99,235,0.08)" />
          )}
          {places.map((p) => (
            <React.Fragment key={p.index}>
              <Circle
                center={p.center}
                radius={p.radiusM}
                strokeColor={p.hit ? ORANGE : GREY}
                strokeWidth={p.hit ? 3 : 2}
                fillColor={p.hit ? "rgba(245,158,11,0.25)" : "rgba(100,116,139,0.15)"}
              />
              <Marker coordinate={p.center} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                <View style={[s.pin, { backgroundColor: p.hit ? ORANGE : GREY }]}>
                  <Text style={s.pinText}>{p.index + 1}</Text>
                </View>
              </Marker>
            </React.Fragment>
          ))}
        </MapView>
      </View>
      <Text style={s.note}>{t("areaAlert.why.places", { count: places.length })}</Text>
      {!!area && <Text style={s.note}>{t("areaAlert.why.legend")}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  line: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.tone.info.bg,
    borderWidth: 1,
    borderColor: theme.tone.info.border,
  },
  lineText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "700", color: theme.tone.info.fg },
  mapBox: { height: 210, borderRadius: 14, overflow: "hidden", backgroundColor: "#E0E7EF" },
  pin: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFFFFF" },
  pinText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  note: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: theme.colors.textSecondary },
});
