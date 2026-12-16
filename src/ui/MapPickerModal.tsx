// src/ui/MapPickerModal.tsx
// T1.9EO: choose a place on a full-screen map. Inside a scrolling page the scroll view took the
// finger before the map on iPhone, so the pin could neither be tapped nor dragged (tester 14.12).
// Here nothing scrolls under the map: a tap moves the pin, a long press drags it, the address
// field finds a place, and «Bruk dette stedet» hands the point back. Same map as registration.
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../i18n/I18nProvider";
import { APP_MAP_TYPE } from "../lib/mapStyle";
import { reverseGeocodeToLabel } from "../lib/reverseGeocode";
import { AddressSearch } from "./AddressSearch";
import { Button } from "./kit";
import { theme } from "./theme";

export type PickerPoint = { latitude: number; longitude: number };

type Props = {
  visible: boolean;
  start: PickerPoint;
  /** An extra grey pin, for example where a lost pet was last seen. */
  reference?: PickerPoint | null;
  onClose: () => void;
  onPick: (point: PickerPoint) => void;
};

const DELTA = 0.006;

export function MapPickerModal({ visible, start, reference, onClose, onPick }: Props) {
  const { t, language } = useI18n();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const [point, setPoint] = useState<PickerPoint>(start);
  const [label, setLabel] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const labelReq = useRef(0);

  // Each time the picker opens it starts where the page's pin is.
  useEffect(() => {
    if (visible) setPoint(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // The address under the pin, for the panel (best effort).
  useEffect(() => {
    if (!visible) return;
    const id = ++labelReq.current;
    setLabel(null);
    const timer = setTimeout(() => {
      reverseGeocodeToLabel(point.latitude, point.longitude, { language })
        .then((l) => id === labelReq.current && setLabel(l))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [visible, point.latitude, point.longitude, language]);

  const moveTo = (next: PickerPoint) => {
    setPoint(next);
    mapRef.current?.animateToRegion({ ...next, latitudeDelta: DELTA, longitudeDelta: DELTA }, 300);
  };

  const myLocation = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      moveTo({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch {
      // The pin stays; the user can tap the map instead.
    } finally {
      setLocating(false);
    }
  };

  return (
    // T1.9EW: Android draws a Google map black in a window without hardware acceleration (tester,
    // Honor phone, 16.12); a Modal is such a window unless asked.
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" hardwareAccelerated onRequestClose={onClose}>
      <View style={s.root}>
        <MapView userInterfaceStyle="light"
          ref={mapRef}
          mapType={APP_MAP_TYPE}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          style={StyleSheet.absoluteFill}
          initialRegion={{ ...start, latitudeDelta: DELTA, longitudeDelta: DELTA }}
          onPress={(e) => setPoint(e.nativeEvent.coordinate)}
        >
          {reference && <Marker coordinate={reference} pinColor="#475569" />}
          <Marker coordinate={point} draggable onDragEnd={(e) => setPoint(e.nativeEvent.coordinate)} />
        </MapView>

        <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={s.topRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("mapPicker.close")} onPress={onClose} style={s.back} hitSlop={8}>
              <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
            </Pressable>
            <View style={s.search}>
              <AddressSearch near={point} onPick={(p) => moveTo({ latitude: p.latitude, longitude: p.longitude })} />
            </View>
          </View>
          <View style={s.chip} pointerEvents="none">
            <Text style={s.chipText}>{t("mapPicker.hint")}</Text>
          </View>
        </View>

        <View style={[s.panel, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grab} />
          <View style={s.labelRow}>
            {label ? (
              <Text style={s.label} numberOfLines={2}>{label}</Text>
            ) : (
              <ActivityIndicator color={theme.colors.textSecondary} />
            )}
          </View>
          <View style={s.row}>
            <Button label={t("mapPicker.myLocation")} variant="neutral" busy={locating} onPress={() => void myLocation()} style={s.flex} />
            <Button label={t("mapPicker.use")} onPress={() => onPick(point)} style={s.flex} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#E8EEF3" },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: 12, gap: 8 },
  topRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  back: { width: 44, height: 48, borderRadius: 12, backgroundColor: theme.colors.card, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  search: { flex: 1 },
  chip: { alignSelf: "center", backgroundColor: "#0F172A", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: theme.colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 10, gap: 12, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
  grab: { width: 40, height: 4, borderRadius: 4, backgroundColor: theme.colors.border, alignSelf: "center" },
  labelRow: { minHeight: 24, justifyContent: "center" },
  label: { fontSize: 16, fontWeight: "700", color: theme.colors.text },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
