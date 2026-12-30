// app/(report)/register.tsx
// T1.9K: the one-page registration. Four numbered cards on one scrolling page: 1 What,
// 2 Details, 3 When and where (with the map screen), 4 Reward (lost) or Where is it now (found).
// Uses the same draft as the current screen, so the map screen works unchanged.
// T1.9AI: the first photo is analysed; the suggested item, colours and brand are offered on a
// card and only used when the user taps «Bruk forslaget» (or picks one of the alternatives).
// T1.9AW: every added photo sends all photos again, so a label photo can add brand and size; once
// the item is chosen, new findings come on a small «Nytt fra bildene» card that fills empty fields.
// Optional size field for everything except animals (quick choices XS-XXL for clothes).
// T1.9BC: editing an existing case uses this form too (?editReportId=...): the case is loaded into
// the form, the type cannot change, stored photos are shown and new ones can be added, and «Lagre
// endringer» sends PATCH /reports/:id (emptied fields are cleared). The server keeps the rules for
// big changes (what, when, where): free during the first 15 minutes, then at most three, an hour
// apart. The old form (create-report.tsx) is gone.
// T1.9CL: camera first for found items. A new found registration opens on PhotoStart (take or
// choose a photo, or skip); the photo goes straight into the existing analysis. Lost items open the
// form directly: the owner is rarely where the item was lost and seldom has a photo. A found item photographed with the camera
// gets the phone's position as its place and "now" as its time; the user can change both.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useConnectivity } from "../../src/lib/connectivity";
import { useFunnel } from "../../src/lib/funnel";
import { deviceRewardCurrency, normalizeCurrency, rewardPresets } from "../../src/lib/rewardCurrency";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { searchNudge } from "../../src/lib/easterEggs";
import { haptic } from "../../src/lib/haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Circle, Marker } from "react-native-maps";
import { APP_MAP_TYPE } from "../../src/lib/mapStyle";
import { areasRegion, SearchAreaShapes, usableAreas } from "../../src/ui/SearchAreaShapes";
import * as Location from "expo-location";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useReportDraft } from "../../src/contexts/ReportDraftContext";
import { useI18n } from "../../src/i18n/I18nProvider";
import { colorName, itemName, categoryName } from "../../src/i18n/catalog";
import { formatDate, formatDateTimeCustom, formatMoney, formatTime } from "../../src/i18n/formatters";
import { API_BASE_URL } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import { captureOneImage, pickOneImage, uploadReportImage } from "../../src/lib/images";
import { fetchMyOrganizations, loadOrganizationChoice, organizationBase, saveOrganizationChoice, type MyOrganization } from "../../src/lib/orgs";
import { useMapLoadWatch } from "../../src/lib/mapWatch";
import { analyzeReportPhotos, type PhotoSuggestion } from "../../src/lib/imageAnalysis";
import { ensureFoundIdentity, ensureLostAuthenticated, isAnonymousUser } from "../../src/lib/authGate";
import { ensureProfileRow } from "../../src/lib/profile";
import { reverseGeocodeToLabel } from "../../src/lib/reverseGeocode";
import { useAddressSuggestions } from "../../src/lib/addressSearch";
import { reportHandledError } from "../../src/lib/sentry";
import { userErrorMessage } from "../../src/lib/userError";
import {
  cleanRewardInput,
  draftFromReport,
  editBody,
  CLOTHING_SIZES,
  isAnimal,
  isLongAgo,
  IDENTIFIER_KIND_LABELS,
  identifierKindsFor,
  itemHintKey,
  missingFields,
  needsCustomPet,
  newClientRequestId,
  occurredAtFor,
  reportBody,
  searchItems,
  showsLetterSizes,
  type Custody,
  type OccurredPrecision,
} from "../../src/lib/registerForm";
import { ALL_COLOR_KEYS, COLOR_SWATCHES, COMMON_COLOR_KEYS, nextColors } from "../../src/ui/colorSwatches";
import { theme } from "../../src/ui/theme";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PhotoStart } from "../../src/ui/PhotoStart";
import { BottomSheet, Button, ConfirmSheet, InfoButton, ScreenHeader } from "../../src/ui/kit";
import type { TranslationKey } from "../../src/i18n/locales/en";

const MAX_IMAGES = 3;
// T1.9N: map shown before a place is chosen when the phone's position is not available.
const NORWAY_REGION = { latitude: 64.5, longitude: 12.5, latitudeDelta: 14, longitudeDelta: 14 };
type PreviewRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/** Map span for the preview: the search radius fits with some margin, at least a few blocks. */
function previewDelta(radiusMeters?: number | null): number {
  return Math.min(1.2, Math.max(0.012, (Number(radiusMeters) || 0) * 4 / 111000));
}

/**
 * T1.9AU: the small, locked map on the form. iOS can ignore the region of a map that mounts
 * before it has a size (it then showed half of Norway), so the map also moves itself to the
 * region once it is ready, and it is mounted anew when the region changes.
 */
function PreviewMap({ region, showsUserLocation, children }: { region: PreviewRegion; showsUserLocation?: boolean; children?: React.ReactNode }) {
  const ref = useRef<MapView>(null);
  const watch = useMapLoadWatch("register.preview");
  return (
    <MapView userInterfaceStyle="light" mapType={APP_MAP_TYPE}
      onMapLoaded={watch.onMapLoaded}
      key={`${region.latitude},${region.longitude},${region.latitudeDelta}`}
      ref={ref}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      initialRegion={region}
      onMapReady={() => {
        watch.onMapReady();
        ref.current?.animateToRegion(region, 0);
      }}
      showsUserLocation={showsUserLocation}
      scrollEnabled={false}
      zoomEnabled={false}
    >
      {children}
    </MapView>
  );
}
// T1.9DR: the reward is offered in every country, in the phone's own currency.
const rewardEnabledForLocale = () => true;

type Section = "what" | "details" | "when" | "extra";
const SECTION_OF: Partial<Record<TranslationKey, Section>> = {
  "register.missing.item": "what",
  "register.missing.pet": "what",
  "register.missing.color": "details",
  "register.missing.time": "when",
  "register.missing.place": "when",
  "register.missing.handedIn": "extra",
  "register.missing.reward": "extra",
};

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ fromPet?: string; petPhotosMissing?: string; type?: string; longAgo?: string; editReportId?: string; camera?: string }>();
  // T1.9BC: editing an existing case.
  const editId = typeof params.editReportId === "string" && params.editReportId ? params.editReportId : null;
  const isEdit = !!editId;
  const { language, t } = useI18n();
  const offline = useConnectivity() === "offline";
  const { draft, setField, setLocation, reset, flush, loading: draftLoading } = useReportDraft();
  const rewardEnabled = useMemo(rewardEnabledForLocale, []);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef<Record<Section, number>>({ what: 0, details: 0, when: 0, extra: 0 });
  const requestIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);

  const [query, setQuery] = useState("");
  const nudge = searchNudge(query);
  const [allColors, setAllColors] = useState(false);
  // T1.9CQ: picked photos live in the draft, so they are still there after leaving the form.
  const images = draft.images ?? [];
  const setImages = (next: string[]) => setField("images", next);
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [rewardOther, setRewardOther] = useState(false);
  const [missing, setMissing] = useState<TranslationKey[]>([]);
  // Once the missing list is shown (after Send), it follows the form: a field that gets filled
  // disappears from the list at once instead of waiting for the next Send.
  useEffect(() => {
    setMissing((prev) => (prev.length ? missingFields(draft, rewardEnabled) : prev));
  }, [draft, rewardEnabled]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitSheet, setLimitSheet] = useState(false);
  const [imageRetry, setImageRetry] = useState<{ reportId: string; uris: string[]; base?: string } | null>(null);
  // T1.9FJ: staff can register a found item for their organization (hotel, school, centre).
  const [orgs, setOrgs] = useState<MyOrganization[]>([]);
  const [forOrg, setForOrg] = useState<string | null>(null);
  // T1.9AI: photo analysis of the first photo; fromPhoto marks the fields that came from it.
  const [photoAi, setPhotoAi] = useState<{ state: "idle" | "loading" | "done"; suggestion: PhotoSuggestion | null }>({
    state: "idle",
    suggestion: null,
  });
  const [fromPhoto, setFromPhoto] = useState<{ colors?: boolean; brand?: boolean; size?: boolean }>({});
  // T1.9AW: what new photos found after the item was chosen (only fields that are still empty).
  const [photoExtras, setPhotoExtras] = useState<{ colors?: string[]; brand?: string; size?: string } | null>(null);
  const photoAiRun = useRef(0);
  // T1.9BC: the stored photos of the case being edited. T1.9DA: the owner can remove them; the
  // removal happens on «Lagre endringer», so leaving the form keeps every photo.
  const [storedImages, setStoredImages] = useState<{ path: string; url: string | null; held: boolean }[]>([]);
  const [removedPaths, setRemovedPaths] = useState<string[]>([]);
  const keptImages = storedImages.filter((img) => !removedPaths.includes(img.path));
  const [editLoading, setEditLoading] = useState(isEdit);
  const [editError, setEditError] = useState<string | null>(null);
  // T1.9BI: after someone has been in touch, the stored reward is the lowest allowed (in NOK).
  const [rewardFloor, setRewardFloor] = useState<number | null>(null);
  // T1.9ER: while an area alert or nearby visibility runs, photos and the item are locked.
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const editSavedRef = useRef(false);
  const editPointRef = useRef<string | null>(null);
  const maxNewImages = Math.max(0, MAX_IMAGES - keptImages.length);
  // T1.9CL: the photo step before the form (new found registrations only).
  const [photoStart, setPhotoStart] = useState(!isEdit);
  const [startBusy, setStartBusy] = useState(false);
  // T1.9CL: "lat,lng" of the place taken from the phone with the photo (the note hides when it moves).
  const [placeFromPhoto, setPlaceFromPhoto] = useState<string | null>(null);
  const autoPlaceRun = useRef(0);

  const type: "LOST" | "FOUND" = draft.type === "FOUND" ? "FOUND" : "LOST";
  // T1.9FJ: the organization this found item is registered for, or null for «myself».
  const chosenOrg = type === "FOUND" && !isEdit ? orgs.find((o) => o.organizationId === forOrg) ?? null : null;
  useEffect(() => {
    if (isEdit || type !== "FOUND") return;
    let live = true;
    void (async () => {
      const [list, choice] = await Promise.all([fetchMyOrganizations(), loadOrganizationChoice()]);
      if (!live) return;
      setOrgs(list);
      setForOrg(list.some((o) => o.organizationId === choice) ? choice : null);
    })();
    return () => {
      live = false;
    };
  }, [isEdit, type]);
  const chooseOrg = (id: string | null) => {
    setForOrg(id);
    void saveOrganizationChoice(id);
  };
  const precision: OccurredPrecision = draft.occurredPrecision || "EXACT";
  const occurred = draft.occurredAtISO ? new Date(draft.occurredAtISO) : null;

  // The start screen says which kind of report this is; "Mistet for lenge siden?" starts with a year.
  useEffect(() => {
    if (draftLoading || isEdit) return;
    if (params.type === "LOST" || params.type === "FOUND") setField("type", params.type);
    if (params.longAgo === "1") setField("occurredPrecision", "YEAR");
    if (!draft.occurredAtISO) setField("occurredAtISO", new Date().toISOString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftLoading, params.type, params.longAgo]);

  // T1.9FX: the app icon's quick actions open this form even when nobody is signed in (tester
  // 25.12). A lost report needs an account, so the sign-in screen comes first, with its own
  // explanation. A found report may be sent as a guest, so a guest session starts now; without a
  // session the place name could not be looked up, and the form said the place was missing.
  const [identityTick, setIdentityTick] = useState(0);
  useEffect(() => {
    if (draftLoading || isEdit) return;
    let live = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!live || data.session) return;
      const wanted = params.type === "FOUND" || params.type === "LOST" ? params.type : type;
      if (wanted === "LOST") {
        router.replace({ pathname: "/(auth)/login", params: { returnTo: "/(report)/register?type=LOST", intent: "lost" } });
        return;
      }
      try {
        await ensureFoundIdentity();
        if (live) setIdentityTick((n) => n + 1);
      } catch {
        // The submit step tries again and shows its own message.
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftLoading, isEdit, params.type]);

  // T1.9CL: a restored draft that already has an item goes straight to the form.
  useEffect(() => {
    if (!draftLoading && (draft.subcategoryKey || (draft.images ?? []).length)) setPhotoStart(false);
    // T1.9CQ: back in the form with photos but no item chosen yet: show the photo suggestion again.
    if (!draftLoading && !isEdit && !draft.subcategoryKey && (draft.images ?? []).length) void runPhotoAnalysis(draft.images ?? [], false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftLoading]);

  // T1.9BC: load the case into the form (once), with its stored photos.
  useEffect(() => {
    if (draftLoading || !editId) return;
    let live = true;
    (async () => {
      setEditLoading(true);
      setEditError(null);
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        if (!token) throw Object.assign(new Error("AUTH_REQUIRED"), { code: "AUTH_REQUIRED" });
        const r = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(editId)}`, { headers: { Authorization: `Bearer ${token}` } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.report) throw Object.assign(new Error(String(j?.error || "REPORT_NOT_FOUND")), { code: String(j?.error || "REPORT_NOT_FOUND") });
        if (!live) return;
        await reset();
        const fields = draftFromReport(j.report, j.identifier);
        setRewardFloor(j.reward_locked === true ? Math.round(Number(j.report?.reward_ore || 0) / 100) : null);
        setLockedUntil(typeof j.locked_until === "string" && j.locked_until ? j.locked_until : null);
        if (fields.location) editPointRef.current = `${fields.location.latitude},${fields.location.longitude}`;
        for (const [key, value] of Object.entries(fields)) setField(key as any, value as any);
        const stored = (Array.isArray(j.images) ? j.images : [])
          .map((x: any) => ({ path: String(x?.path || ""), held: x?.moderation_status === "HELD" }))
          .filter((x: { path: string }) => x.path);
        let urls: Record<string, string> = {};
        if (stored.length) {
          const sr = await fetch(`${API_BASE_URL}/storage/signed-download-batch`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ paths: stored.map((x: { path: string }) => x.path) }),
          }).catch(() => null);
          const sj = sr && sr.ok ? await sr.json().catch(() => ({})) : {};
          urls = sj?.urls || {};
        }
        if (live) setStoredImages(stored.map((x: { path: string; held: boolean }) => ({ ...x, url: urls[x.path] || null })));
      } catch (e) {
        if (live) setEditError(userErrorMessage(e, t, "report.create.could.not.load.case.2", "register.edit.load"));
      } finally {
        if (live) setEditLoading(false);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftLoading, editId]);

  // T1.9BC: leaving the edit without saving must not leave the old case in the draft for the next
  // new registration.
  useEffect(() => {
    if (!isEdit) return;
    return () => {
      if (!editSavedRef.current) void reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit]);

  // Place name from the chosen point (editable), as in the current registration.
  const lat = draft.location?.latitude;
  const lng = draft.location?.longitude;
  const confirmed = !!draft.location?.confirmed;
  // T1.9DP: drop-off counts for new cases (never edits): step names only, once per visit.
  const funnelFlow = params.type === "FOUND" || (params.type !== "LOST" && type === "FOUND") ? "register_found" : "register_lost";
  const funnelStep = useFunnel(funnelFlow, !isEdit && !draftLoading);
  useEffect(() => funnelStep("open"), [funnelStep]);
  useEffect(() => {
    if (draft.subcategoryKey) funnelStep("what");
  }, [draft.subcategoryKey, funnelStep]);
  useEffect(() => {
    if (confirmed) funnelStep("where");
  }, [confirmed, funnelStep]);
  const geoReq = useRef(0);
  // T1.9EI: «Stedsnavn» suggests places while the user types (tester 12.12: it looked like a search
  // field). A found case moves its pin to the chosen place; a lost case only takes the name, since
  // its places and areas are drawn on the map.
  const [labelTyping, setLabelTyping] = useState(false);
  const labelSuggest = useAddressSuggestions(
    draft.locationLabel || "",
    language,
    lat != null && lng != null ? { latitude: lat, longitude: lng } : null,
    !labelTyping,
  );
  const pickLabel = async (raw: any) => {
    const item = await labelSuggest.resolve(raw);
    setLabelTyping(false);
    if (!item) return;
    if (type === "FOUND" && Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude))) {
      const latitude = Number(item.latitude), longitude = Number(item.longitude);
      // The chosen name stays: the reverse lookup is skipped for this point.
      editPointRef.current = `${latitude},${longitude}`;
      setLocation({ latitude, longitude, radiusMeters: draft.location?.radiusMeters ?? 10, confirmed: true });
    }
    setField("locationLabel", String(item.main || item.label || ""));
  };
  useEffect(() => {
    if (!confirmed || lat == null || lng == null) return;
    // T1.9BC: an edited case keeps its stored place name until the point is moved.
    if (editPointRef.current === `${lat},${lng}`) return;
    const id = ++geoReq.current;
    reverseGeocodeToLabel(lat, lng, { language })
      .then((label) => {
        if (label && id === geoReq.current) setField("locationLabel", label);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, confirmed, identityTick]);

  // T1.9N: before a place is chosen, the map shows where the phone is (only when location access
  // was already given; the map screen asks for it).
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) return;
        const pos =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (live && pos) setHere({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      } catch {}
    })();
    return () => {
      live = false;
    };
  }, []);

  const hits = useMemo(() => searchItems(query, language), [query, language]);
  // T1.9DX: a colour chosen by the photo check (or earlier) that is not among the common ones is
  // shown first in the short list, so the tick is visible (light blue, navy, beige …).
  const swatchKeys = useMemo(() => {
    if (allColors) return ALL_COLOR_KEYS;
    const chosen = [draft.color, draft.colorSecondary].filter((c): c is string => !!c && !COMMON_COLOR_KEYS.includes(c) && ALL_COLOR_KEYS.includes(c));
    return [...new Set([...chosen, ...COMMON_COLOR_KEYS])];
  }, [allColors, draft.color, draft.colorSecondary]);
  const longAgo = type === "LOST" && isLongAgo(draft.occurredAtISO);
  const areaCount = (draft.searchAreas || []).length;

  /** T1.9AW: the fields a suggestion could still fill (empty ones only; no brand or size for animals). */
  const extrasFrom = (suggestion: PhotoSuggestion | null) => {
    if (!suggestion) return null;
    const extras: { colors?: string[]; brand?: string; size?: string } = {};
    if (suggestion.colors.length && !draft.color) extras.colors = suggestion.colors;
    const pet = isAnimal(draft.category, draft.subcategoryKey);
    if (!pet && suggestion.brand && !String(draft.brand || "").trim()) extras.brand = suggestion.brand;
    if (!pet && suggestion.size && !String(draft.itemSize || "").trim()) extras.size = suggestion.size;
    return Object.keys(extras).length ? extras : null;
  };

  // T1.9AW: all photos are analysed together. Before an item is chosen the result is the item
  // suggestion; after that only new details are offered.
  const runPhotoAnalysis = async (uris: string[], itemChosen: boolean) => {
    const run = ++photoAiRun.current;
    if (itemChosen) {
      setPhotoExtras(null);
      setPhotoAi({ state: "loading", suggestion: null });
      const suggestion = await analyzeReportPhotos(uris);
      if (run !== photoAiRun.current) return;
      setPhotoAi({ state: "done", suggestion: null });
      setPhotoExtras(extrasFrom(suggestion));
      return;
    }
    setPhotoAi({ state: "loading", suggestion: null });
    const suggestion = await analyzeReportPhotos(uris);
    if (run !== photoAiRun.current) return;
    setPhotoAi({ state: "done", suggestion: suggestion && suggestion.status !== "NO_ITEM" ? suggestion : null });
  };

  const addImage = (uri: string) => {
    const next = [...images, uri].slice(0, maxNewImages);
    setImages(next);
    void runPhotoAnalysis(next, !!draft.subcategoryKey);
  };

  const chooseImage = async (camera: boolean) => {
    const uri = camera ? await captureOneImage() : await pickOneImage();
    if (!uri) return;
    addImage(uri);
  };

  /** T1.9CL: a found item photographed now: the place is where the phone is, the time is now. */
  const placeFromHere = async () => {
    const run = ++autoPlaceRun.current;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted || run !== autoPlaceRun.current) return;
      const pos =
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null)) ??
        (await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000 }));
      if (!pos || run !== autoPlaceRun.current) return;
      const { latitude, longitude } = pos.coords;
      setLocation({ latitude, longitude, radiusMeters: 10, confirmed: true });
      setField("occurredPrecision", "EXACT");
      setField("occurredAtISO", new Date().toISOString());
      setPlaceFromPhoto(`${latitude},${longitude}`);
    } catch {}
  };

  /** T1.9CL: the photo step: camera or album, then the form with the analysis running. */
  const startWithPhoto = async (camera: boolean) => {
    if (startBusy) return;
    setStartBusy(true);
    try {
      const uri = camera ? await captureOneImage() : await pickOneImage();
      if (!uri) return;
      addImage(uri);
      setPhotoStart(false);
      if (camera && type === "FOUND" && !confirmed) void placeFromHere();
    } finally {
      setStartBusy(false);
    }
  };

  /** T1.9AW: fills the empty fields the new photos found. */
  const applyPhotoExtras = () => {
    if (!photoExtras) return;
    const marks = { ...fromPhoto };
    if (photoExtras.colors?.length && !draft.color) {
      setField("color", photoExtras.colors[0]);
      setField("colorSecondary", photoExtras.colors[1] ?? "");
      marks.colors = true;
    }
    if (photoExtras.brand && !String(draft.brand || "").trim()) {
      setField("brand", photoExtras.brand);
      marks.brand = true;
    }
    if (photoExtras.size && !String(draft.itemSize || "").trim()) {
      setField("itemSize", photoExtras.size);
      marks.size = true;
    }
    setFromPhoto(marks);
    setPhotoExtras(null);
  };

  const dismissPhotoSuggestion = () => {
    photoAiRun.current++;
    setPhotoAi({ state: "done", suggestion: null });
  };

  /** Uses the photo suggestion (or one of its alternatives); colours and brand only fill empty fields. */
  const applyPhotoSuggestion = (item: string, category: string | null) => {
    const suggestion = photoAi.suggestion;
    if (category) setField("category", category);
    setField("subcategoryKey", item);
    const marks: { colors?: boolean; brand?: boolean; size?: boolean } = {};
    if (suggestion?.colors.length && !draft.color) {
      setField("color", suggestion.colors[0]);
      setField("colorSecondary", suggestion.colors[1] ?? "");
      marks.colors = true;
    }
    if (suggestion?.brand && !isAnimal(draft.category, draft.subcategoryKey) && !String(draft.brand || "").trim()) {
      setField("brand", suggestion.brand);
      marks.brand = true;
    }
    // T1.9AW: a size read from a label, same rule as brand (the chosen item decides, not the old one).
    if (suggestion?.size && !isAnimal(category ?? undefined, item) && !String(draft.itemSize || "").trim()) {
      setField("itemSize", suggestion.size);
      marks.size = true;
    }
    setFromPhoto(marks);
    dismissPhotoSuggestion();
  };

  const setDate = (d: Date, nextPrecision: OccurredPrecision = precision) => {
    setField("occurredPrecision", nextPrecision);
    setField("occurredAtISO", occurredAtFor(d, nextPrecision));
  };
  const dateLabel = !occurred
    ? t("register.when.pickDate")
    : precision === "YEAR"
      ? String(occurred.getFullYear())
      : precision === "MONTH"
        ? formatDateTimeCustom(occurred, language, { month: "long", year: "numeric" })
        : formatDate(occurred, language);

  const goToMissing = (list: TranslationKey[]) => {
    const first = list.map((k) => SECTION_OF[k]).find(Boolean) as Section | undefined;
    if (first) scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current[first] - 12), animated: true });
  };

  const uploadImages = async (reportId: string, uris: string[], base = "") => {
    // T1.9BC: new photos on an edited case come after the stored ones.
    const offset = isEdit ? keptImages.length : 0;
    const results = await Promise.allSettled(uris.map((uri, i) => uploadReportImage(reportId, uri, offset + i, base)));
    return uris.filter((_, i) => results[i].status === "rejected");
  };

  // T1.9BC: after «Lagre endringer» the case opens with a short confirmation.
  const finishEdit = async (reportId: string) => {
    editSavedRef.current = true;
    await reset();
    router.replace({ pathname: "/report-details/[id]", params: { id: reportId, updated: "1" } });
  };

  const submitEdit = async () => {
    if (!editId) return;
    const list = missingFields(draft, rewardEnabled);
    setMissing(list);
    if (list.length) {
      goToMissing(list);
      return;
    }
    if (submittingRef.current) return;
    setError(null);
    submittingRef.current = true;
    setSaving(true);
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (!token) throw Object.assign(new Error("AUTH_REQUIRED"), { code: "AUTH_REQUIRED" });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(editId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(editBody(draft, { language, rewardEnabled })),
          signal: controller.signal,
        });
      } catch (e: any) {
        const code = e?.name === "AbortError" ? "NETWORK_TIMEOUT" : "NETWORK_ERROR";
        throw Object.assign(new Error(code), { code });
      } finally {
        clearTimeout(timer);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = String(data?.error || `HTTP_${response.status}`);
        throw Object.assign(new Error(code), { code, status: response.status });
      }
      // T1.9DA: remove the photos the owner took away, then add the new ones.
      for (const path of removedPaths) {
        const rr = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(editId)}/images/remove`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ path }),
        }).catch(() => null);
        if (!rr || (!rr.ok && rr.status !== 404)) throw Object.assign(new Error("IMAGE_REMOVE_FAILED"), { code: "IMAGE_REMOVE_FAILED" });
      }
      const failed = images.length ? await uploadImages(editId, images) : [];
      if (failed.length) {
        setImageRetry({ reportId: editId, uris: failed });
        return;
      }
      await finishEdit(editId);
    } catch (e: any) {
      const code = String(e?.code || "").toUpperCase();
      if (!(Number(e?.status) >= 400 && Number(e?.status) < 500)) reportHandledError(e, "register.edit", code || undefined);
      setError(userErrorMessage(e, t, "report.create.could.not.save.the.case.please", null));
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const finish = async (reportId: string, orgName?: string) => {
    funnelStep("done");
    const title = draft.subcategoryKey ? itemName(draft.subcategoryKey, language, draft.category) : "";
    await reset();
    requestIdRef.current = null;
    // T1.9FJ: the case belongs to the organization; the receipt offers the next item.
    if (orgName) {
      haptic.success();
      router.replace({ pathname: "/org-receipt", params: { title, org: orgName } });
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (isAnonymousUser(data.session?.user as any)) {
      router.replace({ pathname: "/found-receipt", params: { title, images: String(images.length) } });
      return;
    }
    // T1.9N: the case screen opens with a confirmation and the first matches.
    // T1.9BQ: a success tick when the case is sent.
    haptic.success();
    router.replace({ pathname: "/report-details/[id]", params: { id: reportId, created: "1" } });
  };

  const submit = async (testOverrideWeeklyLimit = false) => {
    funnelStep("submit");
    // T1.9FJ: for an organization the item is handed in there; no place to type.
    const list = missingFields(draft, rewardEnabled).filter((k) => !(chosenOrg && k === "register.missing.handedIn"));
    setMissing(list);
    if (list.length) {
      funnelStep("missing");
      goToMissing(list);
      return;
    }
    if (submittingRef.current) return;
    setError(null);

    // Identity: a found report can be sent as a guest; a lost report needs an account.
    try {
      const session = type === "FOUND" ? await ensureFoundIdentity() : await ensureLostAuthenticated();
      const uid = session?.user?.id;
      if (uid) await ensureProfileRow(uid).catch(() => {});
    } catch (e: any) {
      const code = e?.code || e?.message;
      if (type === "LOST" && (code === "LOGIN_REQUIRED" || code === "UPGRADE_REQUIRED")) {
        await flush();
        router.push({
          pathname: "/(auth)/login",
          params: { returnTo: "/(report)/register", intent: "lost", upgrade: code === "UPGRADE_REQUIRED" ? "1" : undefined },
        });
        return;
      }
      setError(userErrorMessage(e, t, "report.create.could.not.save.the.case.please", "register.identity"));
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      if (!requestIdRef.current) requestIdRef.current = newClientRequestId();
      const body: Record<string, unknown> = reportBody(draft, { language, rewardEnabled, clientRequestId: requestIdRef.current, testOverrideWeeklyLimit });
      const base = chosenOrg ? organizationBase(chosenOrg.organizationId) : "";
      if (chosenOrg) {
        body.custody = "HANDED_IN";
        body.custody_place = chosenOrg.name;
      }
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}${base}/reports`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (e: any) {
        throw Object.assign(new Error(e?.name === "AbortError" ? "NETWORK_TIMEOUT" : "NETWORK_ERROR"), {
          code: e?.name === "AbortError" ? "NETWORK_TIMEOUT" : "NETWORK_ERROR",
        });
      } finally {
        clearTimeout(timer);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = String(data?.error || `HTTP_${response.status}`);
        throw Object.assign(new Error(code), { code, status: response.status, testOverrideAllowed: data?.test_override_allowed === true });
      }
      const reportId = String(data?.report?.id || "");
      const failed = images.length ? await uploadImages(reportId, images, base) : [];
      if (failed.length) {
        setImageRetry({ reportId, uris: failed, base });
        return;
      }
      await finish(reportId, chosenOrg?.name);
    } catch (e: any) {
      const code = String(e?.code || "").toUpperCase();
      if (code === "LOST_REPORT_WEEKLY_LIMIT" && e?.testOverrideAllowed && !testOverrideWeeklyLimit) {
        setLimitSheet(true);
        return;
      }
      if (code === "ACCOUNT_REQUIRED_FOR_LOST") {
        await flush();
        router.push({ pathname: "/(auth)/login", params: { returnTo: "/(report)/register", intent: "lost" } });
        return;
      }
      if (!(Number(e?.status) >= 400 && Number(e?.status) < 500)) reportHandledError(e, "register.create", code || undefined);
      funnelStep("fail");
      setError(
        code === "LOST_REPORT_WEEKLY_LIMIT"
          ? t("report.create.you.can.create.up.to.two")
          : userErrorMessage(e, t, "report.create.could.not.save.the.case.please", null),
      );
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const retryImages = async () => {
    if (!imageRetry) return;
    setSaving(true);
    try {
      const failed = await uploadImages(imageRetry.reportId, imageRetry.uris, imageRetry.base || "");
      if (failed.length) setImageRetry({ ...imageRetry, uris: failed });
      else if (isEdit) await finishEdit(imageRetry.reportId);
      else await finish(imageRetry.reportId, imageRetry.base ? chosenOrg?.name : undefined);
    } finally {
      setSaving(false);
    }
  };

  const numberBadge = (n: number) => (
    <View style={s.badge}>
      <Text style={s.badgeText}>{n}</Text>
    </View>
  );
  const isMissing = (section: Section) => missing.some((k) => SECTION_OF[k] === section);

  // T1.9GA: the app icon's «Ta bilde av funn» opens the camera at once, once per visit. Cancelling
  // the camera leaves the usual photo start screen.
  const cameraOpenedRef = useRef(false);
  useEffect(() => {
    if (cameraOpenedRef.current || params.camera !== "1" || draftLoading || isEdit || !photoStart) return;
    if ((params.type ?? type) !== "FOUND") return;
    cameraOpenedRef.current = true;
    void startWithPhoto(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.camera, draftLoading, isEdit, photoStart, params.type]);

  if (draftLoading || editLoading)
    return (
      <View style={[s.safe, s.center]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );

  // T1.9CL: the route's type decides (the restored draft may still hold the previous type for a frame).
  if (photoStart && !isEdit && (params.type ?? type) === "FOUND")
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <PhotoStart
          busy={startBusy}
          onCamera={() => void startWithPhoto(true)}
          onAlbum={() => void startWithPhoto(false)}
          onSkip={() => setPhotoStart(false)}
          onBack={() => router.back()}
        />
      </>
    );

  const selectedItem = draft.subcategoryKey
    ? draft.subcategoryKey === "CUSTOM"
      ? t("register.what.customPet")
      : itemName(draft.subcategoryKey, language, draft.category)
    : "";
  const hintKey = itemHintKey(draft.subcategoryKey, type, draft.category);
  const animal = isAnimal(draft.category, draft.subcategoryKey);
  const identifierKinds = identifierKindsFor(draft.subcategoryKey);
  const identifierKind =
    draft.identifierKind && identifierKinds.includes(draft.identifierKind) ? draft.identifierKind : identifierKinds[0];
  const colorsText =
    draft.color && draft.colorSecondary
      ? t("catalog.colorPair", { first: colorName(draft.color, language), second: colorName(draft.colorSecondary, language).toLocaleLowerCase() })
      : draft.color
        ? colorName(draft.color, language)
        : t("register.details.noColor");
  const reward = Number(draft.rewardNOK || "0");
  // T1.9DR: the currency stays with the case; a new case uses the phone's currency.
  const rewardCurrency = normalizeCurrency(draft.rewardCurrency) || deviceRewardCurrency();
  const REWARD_PRESETS = rewardPresets(rewardCurrency);

  return (
    <View style={s.safe}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader
        raised
        title={
          isEdit
            ? type === "FOUND"
              ? t("report.create.edit.found.report")
              : t("report.create.edit.lost.report")
            : type === "FOUND"
              ? t("register.title.found")
              : t("register.title.lost")
        }
        subtitle={isEdit ? undefined : t("register.draftSaved")}
        onBack={() => router.back()}
      />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.select({ ios: "padding", android: undefined })}>
        <ScrollView ref={scrollRef} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          {/* T1.9BC: editing an existing case. */}
          {isEdit && !!editError && <InlineNotice tone="error" title={t("report.create.could.not.load.case.2")} body={editError} style={s.notice} />}
          {isEdit && !editError && <InlineNotice tone="info" icon="create-outline" title={t("register.edit.noticeTitle")} body={t("register.edit.noticeBody")} style={s.notice} />}
          {isEdit && !!lockedUntil && (
            <InlineNotice
              tone="warning"
              icon="lock-closed-outline"
              title={t("publicGate.lockedTitle", { date: formatDateTimeCustom(new Date(lockedUntil), language, { day: "numeric", month: "short" }) })}
              body={t("publicGate.lockedBody")}
              style={s.notice}
            />
          )}
          {/* T1.9GV: filled in from «Mine dyr»; the owner adds when and where. */}
          {!isEdit && !!params.fromPet && (
            <InlineNotice
              tone="info"
              icon="paw-outline"
              title={t("pets.filled.title", { name: String(params.fromPet) })}
              body={t(params.petPhotosMissing === "1" ? "pets.filled.bodyPhotosMissing" : "pets.filled.body")}
              actionLabel={t("pets.filled.action")}
              onAction={() => scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current.when - 12), animated: true })}
              style={s.notice}
            />
          )}
          {/* T1.9FJ: register for myself or for the organization (staff only). */}
          {type === "FOUND" && !isEdit && orgs.length > 0 && (
            <View style={s.card}>
              <Text style={s.h2}>{t("register.forOrg.title")}</Text>
              <View style={s.orgSegment} accessibilityRole="radiogroup">
                {[{ id: null as string | null, label: t("register.forOrg.myself") }, ...orgs.map((o) => ({ id: o.organizationId as string | null, label: o.name }))].map((opt) => {
                  const on = forOrg === opt.id;
                  return (
                    <Pressable
                      key={opt.id ?? "me"}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      onPress={() => chooseOrg(opt.id)}
                      style={[s.orgOption, on && s.orgOptionOn]}
                    >
                      <Text style={[s.orgOptionText, on && s.orgOptionTextOn]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {!!chosenOrg && <InlineNotice tone="info" icon="business-outline" title={t("register.forOrg.body", { org: chosenOrg.name })} style={s.notice} />}
            </View>
          )}
          {/* 1 Hva */}
          <View style={[s.card, isMissing("what") && s.cardMissing]} onLayout={(e) => (sectionY.current.what = e.nativeEvent.layout.y)}>
            <View style={s.cardHeader}>
              {numberBadge(1)}
              <Text style={s.h2}>{type === "FOUND" ? t("register.what.titleFound") : t("register.what.titleLost")}</Text>
            </View>
            <View style={s.photos}>
              {keptImages.map((img) => (
                <View key={img.path} accessibilityLabel={img.held ? t("caseDetail.imageHeldTitle") : t("register.edit.storedPhoto")}>
                  {img.url ? <Image source={{ uri: img.url }} style={[s.photo, img.held && s.photoHeld]} /> : <View style={[s.photo, s.photoMissing]} />}
                  {img.held && (
                    <View style={s.photoHeldBadge}>
                      <Ionicons name="eye-off-outline" size={14} color="#FFFFFF" />
                    </View>
                  )}
                  {(!lockedUntil || img.held) && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("register.what.removePhoto")}
                      style={s.photoRemove}
                      onPress={() => setRemovedPaths((list) => [...list, img.path])}
                    >
                      <Ionicons name="close" size={16} color="#FFFFFF" />
                    </Pressable>
                  )}
                </View>
              ))}
              {images.map((uri) => (
                <View key={uri}>
                  <Image source={{ uri }} style={s.photo} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("register.what.removePhoto")}
                    style={s.photoRemove}
                    onPress={() => {
                      setImages(images.filter((x) => x !== uri));
                      // T1.9AI: the suggestion belongs to the first photo. T1.9AW: findings from removed photos go too.
                      if (uri === images[0]) dismissPhotoSuggestion();
                      setPhotoExtras(null);
                    }}
                  >
                    <Ionicons name="close" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
              {images.length < maxNewImages && !lockedUntil && (
                <>
                  <Pressable accessibilityRole="button" style={s.photoAdd} onPress={() => void chooseImage(true)}>
                    <Ionicons name="camera-outline" size={22} color={theme.colors.text} />
                    <Text style={s.photoAddText} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t("register.what.camera")}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={s.photoAdd} onPress={() => void chooseImage(false)}>
                    <Ionicons name="images-outline" size={22} color={theme.colors.text} />
                    <Text style={s.photoAddText} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t("register.what.album")}</Text>
                  </Pressable>
                </>
              )}
            </View>

            {/* T1.9AI: photo first; suggestion from the photo, or a few alternatives when unsure. */}
            {!draft.subcategoryKey && images.length === 0 && (
              <View style={s.itemHint}>
                <Ionicons name="sparkles-outline" size={18} color="#1D4ED8" />
                <Text style={s.itemHintText}>{t("register.photo.hint")}</Text>
              </View>
            )}
            {!draft.subcategoryKey && photoAi.state === "loading" && (
              <View style={s.photoAiBox} accessibilityRole="progressbar" accessibilityLabel={t("register.photo.analyzing")}>
                <View style={s.rowCenter}>
                  <ActivityIndicator color="#1D4ED8" />
                  <Text style={s.photoAiTitle}>{t("register.photo.analyzing")}</Text>
                </View>
                <Text style={s.mutedSmall}>{t("register.photo.analyzingBody")}</Text>
              </View>
            )}
            {!draft.subcategoryKey && photoAi.state === "done" && photoAi.suggestion?.status === "OK" && photoAi.suggestion.item && (
              <View style={s.photoAiSuggestion}>
                <View style={s.rowCenter}>
                  {images[0] ? <Image source={{ uri: images[0] }} style={s.photoAiThumb} /> : null}
                  <View style={s.flex}>
                    <Text style={s.photoAiLabel}>{t("register.photo.suggestionLabel")}</Text>
                    <Text style={s.photoAiItem}>{itemName(photoAi.suggestion.item, language, photoAi.suggestion.category ?? undefined)}</Text>
                    {(photoAi.suggestion.colors.length > 0 || !!photoAi.suggestion.brand || !!photoAi.suggestion.size) && (
                      <Text style={s.photoAiMeta}>
                        {[
                          photoAi.suggestion.colors.length === 2
                            ? t("catalog.colorPair", {
                                first: colorName(photoAi.suggestion.colors[0], language),
                                second: colorName(photoAi.suggestion.colors[1], language).toLocaleLowerCase(),
                              })
                            : photoAi.suggestion.colors[0]
                              ? colorName(photoAi.suggestion.colors[0], language)
                              : "",
                          photoAi.suggestion.brand ?? "",
                          photoAi.suggestion.size ? t("register.photo.sizeValue", { size: photoAi.suggestion.size }) : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={s.photoAiButtons}>
                  <Pressable
                    accessibilityRole="button"
                    style={[s.photoAiButton, s.photoAiButtonPrimary]}
                    onPress={() => applyPhotoSuggestion(photoAi.suggestion!.item!, photoAi.suggestion!.category)}
                  >
                    <Text style={s.photoAiButtonPrimaryText}>{t("register.photo.use")}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={s.photoAiButton} onPress={dismissPhotoSuggestion}>
                    <Text style={s.photoAiButtonText}>{t("register.photo.chooseSelf")}</Text>
                  </Pressable>
                </View>
                <Text style={s.mutedSmall}>{t("register.photo.check")}</Text>
                <Text style={s.mutedSmall}>{t("register.photo.privacy")}</Text>
              </View>
            )}
            {!draft.subcategoryKey && photoAi.state === "done" && photoAi.suggestion?.status === "UNSURE" && photoAi.suggestion.alternatives.length > 0 && (
              <View style={s.photoAiUnsure}>
                <Text style={s.photoAiUnsureTitle}>{t("register.photo.unsureTitle")}</Text>
                <Text style={s.photoAiUnsureBody}>{t("register.photo.unsureBody")}</Text>
                <View style={s.chips}>
                  {photoAi.suggestion.alternatives.map((alt) => (
                    <Pressable
                      key={alt.key}
                      accessibilityRole="button"
                      style={s.chip}
                      onPress={() => applyPhotoSuggestion(alt.key, alt.category)}
                    >
                      <Text style={s.chipText}>{itemName(alt.key, language, alt.category ?? undefined)}</Text>
                    </Pressable>
                  ))}
                  <Pressable accessibilityRole="button" style={s.chip} onPress={dismissPhotoSuggestion}>
                    <Text style={s.chipText}>{t("register.photo.other")}</Text>
                  </Pressable>
                </View>
                <Text style={s.mutedSmall}>{t("register.photo.privacy")}</Text>
              </View>
            )}

            {/* T1.9AW: after the item is chosen, new photos can still add colour, brand and size. */}
            {!!draft.subcategoryKey && photoAi.state === "loading" && (
              <View style={[s.rowCenter, s.photoExtrasLoading]} accessibilityRole="progressbar" accessibilityLabel={t("register.photo.analyzingMore")}>
                <ActivityIndicator color="#1D4ED8" />
                <Text style={s.mutedSmall}>{t("register.photo.analyzingMore")}</Text>
              </View>
            )}
            {!!draft.subcategoryKey && !!photoExtras && (
              <View style={s.photoExtras}>
                <Text style={s.photoAiLabel}>{t("register.photo.extrasLabel")}</Text>
                <Text style={s.photoAiMeta}>
                  {[
                    photoExtras.colors?.length === 2
                      ? t("catalog.colorPair", {
                          first: colorName(photoExtras.colors[0], language),
                          second: colorName(photoExtras.colors[1], language).toLocaleLowerCase(),
                        })
                      : photoExtras.colors?.[0]
                        ? colorName(photoExtras.colors[0], language)
                        : "",
                    photoExtras.brand ? t("register.photo.brandValue", { brand: photoExtras.brand }) : "",
                    photoExtras.size ? t("register.photo.sizeValue", { size: photoExtras.size }) : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <View style={s.photoAiButtons}>
                  <Pressable accessibilityRole="button" style={[s.photoAiButton, s.photoAiButtonPrimary]} onPress={applyPhotoExtras}>
                    <Text style={s.photoAiButtonPrimaryText}>{t("register.photo.extrasUse")}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={s.photoAiButton} onPress={() => setPhotoExtras(null)}>
                    <Text style={s.photoAiButtonText}>{t("register.photo.extrasNo")}</Text>
                  </Pressable>
                </View>
                <Text style={s.mutedSmall}>{t("register.photo.extrasHelp")}</Text>
              </View>
            )}

            {draft.subcategoryKey ? (
              <View style={s.selected}>
                <View style={s.flex}>
                  <Text style={s.selectedName}>{selectedItem}</Text>
                  <Text style={s.muted}>{categoryName(draft.category, language)}</Text>
                </View>
                {!lockedUntil && (
                  <Pressable accessibilityRole="button" style={s.linkButton} onPress={() => setField("subcategoryKey", "")}>
                    <Text style={s.link}>{t("register.change")}</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <View style={s.field}>
                <Text style={s.label}>
                  {t("register.what.searchLabel")}
                </Text>
                <TextInput
                  accessibilityLabel={t("register.what.searchLabel")}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  spellCheck={false}
                  placeholder={t("register.what.searchPlaceholder")}
                  placeholderTextColor="#5E6B7F"
                  style={s.input}
                />
                {/* T1.9BO / T1.9DJ: a small «have you checked?» nudge before the results. */}
                {type === "LOST" && nudge && (
                  <View style={s.eggNudge} accessibilityLiveRegion="polite">
                    <Ionicons name={nudge.icon as any} size={16} color={theme.tone.info.icon} />
                    <Text style={s.eggNudgeText}>{t(nudge.key as TranslationKey)}</Text>
                  </View>
                )}
                {hits.length > 0 && (
                  <View style={s.hits}>
                    {hits.map((hit, i) => (
                      <Pressable
                        key={`${hit.category}:${hit.key}`}
                        accessibilityRole="button"
                        style={[s.hit, i < hits.length - 1 && s.hitBorder]}
                        onPress={() => {
                          setField("category", hit.category);
                          setField("subcategoryKey", hit.key);
                          setQuery("");
                        }}
                      >
                        <Text style={s.hitName}>{hit.name}</Text>
                        <Text style={s.mutedSmall}>{hit.categoryName}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                {query.trim().length >= 2 && hits.length === 0 && (
                  <Pressable
                    accessibilityRole="button"
                    style={s.linkButton}
                    onPress={() => {
                      setField("category", "PETS");
                      setField("subcategoryKey", "CUSTOM");
                      setField("subcategoryCustom", query.trim());
                      setQuery("");
                    }}
                  >
                    <Text style={s.link}>{t("register.what.otherPet", { name: query.trim() })}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {/* T1.9U: advice for some items (frame number, rental scooters, ID documents, cards, cash). */}
            {hintKey && (
              <View style={s.itemHint}>
                <Ionicons name="information-circle-outline" size={18} color="#1D4ED8" />
                <Text style={s.itemHintText}>{t(hintKey)}</Text>
              </View>
            )}
            {/* T1.9V: private identifier; never shown to the other party, only used for matching. */}
            {identifierKinds.length > 0 && (
              <View style={s.field}>
                <Text style={s.label}>{t("register.identifier.label")}</Text>
                <View style={s.chips}>
                  {identifierKinds.map((kind) => (
                    <Pressable
                      key={kind}
                      accessibilityRole="button"
                      accessibilityState={{ selected: kind === identifierKind }}
                      style={[s.chip, kind === identifierKind && s.chipOn]}
                      onPress={() => setField("identifierKind", kind)}
                    >
                      <Text style={[s.chipText, kind === identifierKind && s.chipTextOn]}>{t(IDENTIFIER_KIND_LABELS[kind])}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  accessibilityLabel={t("register.identifier.label")}
                  value={draft.identifierValue || ""}
                  onChangeText={(v) => setField("identifierValue", v)}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder={t("register.identifier.placeholder")}
                  placeholderTextColor="#5E6B7F"
                  style={s.input}
                />
                <View style={s.itemHint}>
                  <Ionicons name="lock-closed-outline" size={18} color="#1D4ED8" />
                  <Text style={s.itemHintText}>{t("register.identifier.privacy")}</Text>
                </View>
              </View>
            )}
            {needsCustomPet(draft.category, draft.subcategoryKey) && (
              <View style={s.field}>
                <Text style={s.label}>
                  {t("register.what.petLabel")}
                </Text>
                <TextInput
                  accessibilityLabel={t("register.what.petLabel")}
                  value={draft.subcategoryCustom || ""}
                  onChangeText={(v) => setField("subcategoryCustom", v)}
                  style={s.input}
                />
              </View>
            )}
            {/* T1.9AJ: pets – name and breed; the owner also says how to approach the animal. */}
            {animal && (
              <>
                <View style={s.petRow}>
                  <View style={[s.field, s.flex]}>
                    <Text style={s.label}>{type === "FOUND" ? t("register.pet.nameFound") : t("register.pet.name")}</Text>
                    <TextInput
                      accessibilityLabel={type === "FOUND" ? t("register.pet.nameFound") : t("register.pet.name")}
                      value={draft.petName || ""}
                      onChangeText={(v) => setField("petName", v)}
                    autoCorrect={false}
                    spellCheck={false}
                    autoCapitalize="words"
                      maxLength={40}
                      style={s.input}
                    />
                  </View>
                  <View style={[s.field, s.flex]}>
                    <Text style={s.label}>{t("register.pet.breed")}</Text>
                    <TextInput
                      accessibilityLabel={t("register.pet.breed")}
                      value={draft.petBreed || ""}
                      onChangeText={(v) => setField("petBreed", v)}
                    autoCorrect={false}
                    spellCheck={false}
                      maxLength={60}
                      style={s.input}
                    />
                  </View>
                </View>
                {type === "LOST" && (
                  <View style={s.field}>
                    <Text style={s.label}>{t("register.pet.temperamentTitle")}</Text>
                    {(["SHY", "CALM"] as const).map((value) => {
                      const on = draft.petTemperament === value;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          style={[s.option, on && s.optionOn]}
                          onPress={() => setField("petTemperament", on ? "" : value)}
                        >
                          <View style={[s.radio, on && s.radioOn]} />
                          <Text style={[s.optionTitle, s.flex]}>{t(`register.pet.${value}` as TranslationKey)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </>
            )}
          </View>

          {/* 2 Detaljer */}
          <View style={[s.card, isMissing("details") && s.cardMissing]} onLayout={(e) => (sectionY.current.details = e.nativeEvent.layout.y)}>
            <View style={s.cardHeader}>
              {numberBadge(2)}
              <Text style={s.h2}>{t("register.details.title")}</Text>
            </View>
            <View style={s.rowBetween}>
              <Text style={s.label}>
                {t("register.details.color")}
                {fromPhoto.colors && draft.color ? <Text style={s.fromPhoto}>{` · ${t("register.photo.fromPhoto")}`}</Text> : null}
              </Text>
              <Text style={s.muted}>{colorsText}</Text>
            </View>
            <View style={s.swatches}>
              {swatchKeys.map((key) => {
                const sw = COLOR_SWATCHES[key];
                const order = key === draft.color ? 1 : key === draft.colorSecondary ? 2 : 0;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: order > 0 }}
                    accessibilityLabel={
                      order === 1
                        ? t("register.details.mainColor", { color: colorName(key, language) })
                        : order === 2
                          ? t("register.details.secondColor", { color: colorName(key, language) })
                          : colorName(key, language)
                    }
                    onPress={() => {
                      const next = nextColors(draft.color || "", draft.colorSecondary || "", key);
                      setField("color", next.color);
                      setField("colorSecondary", next.colorSecondary);
                    }}
                    style={[s.swatch, { backgroundColor: sw?.fill || "#F1F5F9" }, order > 0 && s.swatchOn]}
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
            <Text style={s.mutedSmall}>{t("register.details.colorHelp")}</Text>
            {/* Brand does not apply to animals. */}
            {!animal && (
            <View style={s.field}>
              <Text style={s.label}>
                {t("register.details.brand")}
                {fromPhoto.brand && !!draft.brand ? <Text style={s.fromPhoto}>{` · ${t("register.photo.fromPhoto")}`}</Text> : null}
              </Text>
              <TextInput
                accessibilityLabel={t("register.details.brand")}
                value={draft.brand || ""}
                onChangeText={(v) => setField("brand", v)}
                // T1.9DD: brand names are not words; no dictionary suggestions or autocorrect.
                autoCorrect={false}
                spellCheck={false}
                autoCapitalize="words"
                style={s.input}
              />
            </View>
            )}
            {/* T1.9AW: optional size for everything except animals; quick choices for clothes. */}
            {!animal && (
            <View style={s.field}>
              <Text style={s.label}>
                {t("register.details.size")}
                {fromPhoto.size && !!draft.itemSize ? <Text style={s.fromPhoto}>{` · ${t("register.photo.fromPhoto")}`}</Text> : null}
              </Text>
              {showsLetterSizes(draft.category, draft.subcategoryKey) && (
                <View style={[s.chips, s.sizeChips]}>
                  {CLOTHING_SIZES.map((size) => {
                    const on = String(draft.itemSize || "").trim().toUpperCase() === size;
                    return (
                      <Pressable
                        key={size}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={[s.chip, on && s.chipStrong]}
                        onPress={() => setField("itemSize", on ? "" : size)}
                      >
                        <Text style={[s.chipText, on && s.chipStrongText]}>{size}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              <TextInput
                accessibilityLabel={t("register.details.size")}
                value={draft.itemSize || ""}
                onChangeText={(v) => setField("itemSize", v.slice(0, 30))}
                autoCorrect={false}
                spellCheck={false}
                placeholder={t("register.details.sizePlaceholder")}
                placeholderTextColor={theme.colors.muted}
                maxLength={30}
                style={s.input}
              />
            </View>
            )}
            <View style={s.field}>
              <Text style={s.label}>
                {t("register.details.description")}
              </Text>
              <TextInput
                accessibilityLabel={t("register.details.description")}
                value={draft.description || ""}
                onChangeText={(v) => setField("description", v)}
                style={[s.input, s.textarea]}
                multiline
                textAlignVertical="top"
              />
              <Text style={s.mutedSmall}>{type === "LOST" ? t("register.details.descriptionHelpLost") : t("register.details.descriptionHelpFound")}</Text>
            </View>
          </View>

          {/* 3 When and where */}
          <View style={[s.card, isMissing("when") && s.cardMissing]} onLayout={(e) => (sectionY.current.when = e.nativeEvent.layout.y)}>
            <View style={s.cardHeader}>
              {numberBadge(3)}
              <Text style={s.h2}>{type === "FOUND" ? t("register.when.titleFound") : t("register.when.titleLost")}</Text>
            </View>
            {/* T1.9X: a label over each field so it is clear which one is the date and which the time. */}
            <View style={s.twoCols}>
              <View style={[s.flex, s.field]}>
                <Text style={s.label}>{t("register.when.dateLabel")}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t("register.when.dateLabel")}: ${dateLabel}`}
                  style={[s.input, s.pick, s.pickRow]}
                  onPress={() => setPicker("date")}
                >
                  <Ionicons name="calendar-outline" size={18} color={theme.colors.textSecondary} />
                  <Text style={s.pickText}>{dateLabel}</Text>
                </Pressable>
              </View>
              {precision === "EXACT" && (
                <View style={[s.flex, s.field]}>
                  <Text style={s.label}>{t("register.when.timeLabel")}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("register.when.timeLabel")}
                    style={[s.input, s.pick, s.pickRow]}
                    onPress={() => setPicker("time")}
                  >
                    <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
                    <Text style={s.pickText}>{occurred ? t("register.when.about", { time: formatTime(occurred, language) }) : "–"}</Text>
                  </Pressable>
                </View>
              )}
            </View>
            {/* T1.9CB: date and time only; the quick choices (now, today, more than a year ago) are
                gone. A date more than a year back still shows the historic notice below. */}
            {longAgo && (
              <InlineNotice tone="warning" icon="hourglass-outline" title={t("register.when.historicTitle")} body={t("register.when.historicBody")} style={s.notice} />
            )}

            <View style={s.divider} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("register.where.open")}
              onPress={() => {
                // T1.9CL: a place chosen on the map wins over a position still on its way.
                autoPlaceRun.current++;
                // T1.9FW: with no place chosen yet, the picker opens where the phone is (as the preview shows),
                // not at the country's default centre.
                const start = !confirmed && here ? { startLat: String(here.latitude), startLng: String(here.longitude) } : {};
                router.push({ pathname: "/(report)/map", params: { reportType: type, ...start } });
              }}
              style={s.mapBox}
            >
              {confirmed && lat != null && lng != null && type === "LOST" && usableAreas(draft.searchAreas).length > 0 ? (
                // T1.9BH: a lost case shows its places, routes and areas, not one circle.
                <PreviewMap region={areasRegion(usableAreas(draft.searchAreas)) ?? { latitude: lat, longitude: lng, latitudeDelta: 0.02, longitudeDelta: 0.02 }}>
                  <SearchAreaShapes areas={usableAreas(draft.searchAreas)} />
                </PreviewMap>
              ) : confirmed && lat != null && lng != null ? (
                <PreviewMap region={{ latitude: lat, longitude: lng, latitudeDelta: previewDelta(draft.location?.radiusMeters), longitudeDelta: previewDelta(draft.location?.radiusMeters) }}>
                  <Marker coordinate={{ latitude: lat, longitude: lng }} />
                  {type === "LOST" && !!draft.location?.radiusMeters && (
                    <Circle
                      center={{ latitude: lat, longitude: lng }}
                      radius={draft.location.radiusMeters}
                      strokeColor="#2563EB"
                      fillColor="rgba(37,99,235,.12)"
                    />
                  )}
                </PreviewMap>
              ) : (
                <>
                  <PreviewMap region={here ? { ...here, latitudeDelta: 0.02, longitudeDelta: 0.02 } : NORWAY_REGION} showsUserLocation={!!here} />
                  <View style={s.mapHint}>
                    <Text style={s.mapPillText}>{type === "FOUND" ? t("register.where.pickFound") : t("register.where.pickLost")}</Text>
                  </View>
                </>
              )}
              <View style={s.mapPill}>
                <Text style={s.mapPillText}>{confirmed ? t("register.where.change") : t("register.where.choose")}</Text>
              </View>
            </Pressable>
            {confirmed && placeFromPhoto === `${lat},${lng}` && <Text style={s.mutedSmall}>{t("register.where.fromHere")}</Text>}
            {confirmed && (
              <View style={s.field}>
                <Text style={s.label}>
                  {t("register.where.placeName")}
                </Text>
                <TextInput
                  accessibilityLabel={t("register.where.placeName")}
                  value={draft.locationLabel || ""}
                  onChangeText={(v) => {
                    setLabelTyping(true);
                    setField("locationLabel", v);
                  }}
                  onBlur={() => setTimeout(() => setLabelTyping(false), 300)}
                  style={s.input}
                />
                {labelTyping && labelSuggest.suggestions.length > 0 && (
                  <View style={s.labelList}>
                    {labelSuggest.suggestions.map((item) => (
                      <Pressable key={item.id || item.label} accessibilityRole="button" style={s.labelItem} onPress={() => void pickLabel(item)}>
                        <Text style={s.labelMain} numberOfLines={1}>{item.main || item.label}</Text>
                        {item.secondary ? <Text style={s.mutedSmall} numberOfLines={1}>{item.secondary}</Text> : null}
                      </Pressable>
                    ))}
                  </View>
                )}
                {type === "LOST" && areaCount > 0 && <Text style={s.mutedSmall}>{t("register.where.areas", { count: areaCount })}</Text>}
                <Text style={s.mutedSmall}>{t("register.where.private")}</Text>
              </View>
            )}
          </View>

          {/* 4 Reward (lost) / Where is it now (found) */}
          {type === "LOST" && rewardEnabled && (
            <View style={[s.card, isMissing("extra") && s.cardMissing]} onLayout={(e) => (sectionY.current.extra = e.nativeEvent.layout.y)}>
              <View style={s.cardHeader}>
                {numberBadge(4)}
                <Text style={[s.h2, s.flex]}>{t("register.reward.title")}</Text>
                {/* T1.9BA */}
                <InfoButton title={t("register.reward.infoTitle")} body={t("register.reward.infoBody")} />
              </View>
              <View style={s.chips}>
                {REWARD_PRESETS.map((amount) => {
                  const on = !rewardOther && reward === amount;
                  const below = rewardFloor !== null && amount < rewardFloor;
                  return (
                    <Pressable
                      key={amount}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on, disabled: below }}
                      disabled={below}
                      style={[s.chip, on && s.chipOn, below && s.chipDisabled]}
                      onPress={() => {
                        setRewardOther(false);
                        setField("rewardNOK", String(amount));
                      }}
                    >
                      <Text style={[s.chipText, on && s.chipTextOn]}>{amount === 0 ? t("register.reward.none") : formatMoney(amount, rewardCurrency, language, 0)}</Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: rewardOther || !REWARD_PRESETS.includes(reward) }}
                  style={[s.chip, (rewardOther || !REWARD_PRESETS.includes(reward)) && s.chipOn]}
                  onPress={() => {
                    // Start with an empty field, so typing does not end up after a "0".
                    setRewardOther(true);
                    if (REWARD_PRESETS.includes(reward)) setField("rewardNOK", "");
                  }}
                >
                  <Text style={[s.chipText, (rewardOther || !REWARD_PRESETS.includes(reward)) && s.chipTextOn]}>{t("register.reward.other")}</Text>
                </Pressable>
              </View>
              {(rewardOther || !REWARD_PRESETS.includes(reward)) && (
                <TextInput
                  accessibilityLabel={t("register.reward.amount")}
                  value={draft.rewardNOK === "0" ? "" : draft.rewardNOK || ""}
                  onChangeText={(v) => setField("rewardNOK", cleanRewardInput(v))}
                  placeholder={`${t("register.reward.placeholder")} (${rewardCurrency})`}
                  placeholderTextColor="#5E6B7F"
                  autoFocus={rewardOther}
                  keyboardType="number-pad"
                  style={s.input}
                />
              )}
              {rewardFloor !== null && rewardFloor > 0 && (
                <InlineNotice
                  tone="info"
                  icon="lock-closed-outline"
                  title={t("register.reward.lockedTitle")}
                  body={t("register.reward.lockedBody", { amount: formatMoney(rewardFloor, rewardCurrency, language, 0) })}
                  style={s.notice}
                />
              )}
              <Text style={s.mutedSmall}>{t("register.reward.help")}</Text>
            </View>
          )}

          {type === "FOUND" && !chosenOrg && (
            <View style={[s.card, isMissing("extra") && s.cardMissing]} onLayout={(e) => (sectionY.current.extra = e.nativeEvent.layout.y)}>
              <View style={s.cardHeader}>
                {numberBadge(4)}
                <Text style={[s.h2, s.flex]}>{animal ? t("register.custody.pet.title") : t("register.custody.title")}</Text>
                {/* T1.9BA */}
                <InfoButton title={t("register.custody.infoTitle")} body={t("register.custody.infoBody")} />
              </View>
              {(["WITH_FINDER", "LEFT_AT_PLACE", "HANDED_IN"] as Custody[]).map((value) => {
                const on = (draft.custody || "WITH_FINDER") === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[s.option, on && s.optionOn]}
                    onPress={() => setField("custody", value)}
                  >
                    <View style={[s.radio, on && s.radioOn]} />
                    <View style={s.flex}>
                      <Text style={s.optionTitle}>{t(`register.custody.${animal ? "pet." : ""}${value}` as TranslationKey)}</Text>
                      <Text style={s.mutedSmall}>{t(`register.custody.${animal ? "pet." : ""}${value}.body` as TranslationKey)}</Text>
                    </View>
                  </Pressable>
                );
              })}
              {draft.custody === "HANDED_IN" && (
                <View style={s.field}>
                  <Text style={s.label}>
                    {animal ? t("register.custody.pet.where") : t("register.custody.where")}
                  </Text>
                  <TextInput
                    accessibilityLabel={animal ? t("register.custody.pet.where") : t("register.custody.where")}
                    value={draft.custodyPlace || ""}
                    onChangeText={(v) => setField("custodyPlace", v)}
                    placeholder={t("register.custody.wherePlaceholder")}
                    placeholderTextColor="#5E6B7F"
                    style={s.input}
                    maxLength={200}
                  />
                  <Text style={s.mutedSmall}>{t("register.custody.whereHelp")}</Text>
                </View>
              )}
            </View>
          )}

          {type === "LOST" && !isEdit && <InlineNotice tone="info" icon="time-outline" title={t("register.freePeriod")} style={s.notice} />}
        </ScrollView>

        <View style={s.bottom}>
          {missing.length > 0 && (
            <Text style={s.missing} accessibilityLiveRegion="polite">
              {t("register.missing.title", { list: missing.map((k) => t(k)).join(", ") })}
            </Text>
          )}
          {!!error && <InlineNotice tone="warning" title={t("report.create.could.not.save")} body={error} style={s.notice} />}
          {/* T1.9DE: the draft is kept on the phone; sending waits for the connection. */}
          {offline && <InlineNotice tone="info" icon="cloud-offline-outline" title={t("offline.title")} body={t("offline.draftSaved")} style={s.notice} />}
          {isEdit ? (
            <Button label={t("report.create.save.changes")} onPress={() => void submitEdit()} busy={saving} disabled={!!editError} />
          ) : (
            <Button label={offline ? t("offline.sendLater") : chosenOrg ? t("register.forOrg.send", { org: chosenOrg.name }) : t("register.send")} onPress={() => void submit()} busy={saving} disabled={offline} />
          )}
        </View>
      </KeyboardAvoidingView>

      {picker && Platform.OS === "android" && (
        <DateTimePicker
          value={occurred || new Date()}
          mode={picker}
          maximumDate={picker === "date" ? new Date() : undefined}
          onChange={(event: any, d?: Date) => {
            setPicker(null);
            if (event?.type === "set" && d) setDate(d);
          }}
        />
      )}
      <BottomSheet visible={!!picker && Platform.OS === "ios"} onClose={() => setPicker(null)} accessibilityLabel={t("common.close")}>
        {picker && Platform.OS === "ios" && (
          // T1.9X: a fresh native picker per mode (key) with a fixed spinner height. Reusing one
          // picker for both date (inline) and time (spinner) crashed iOS when the time was tapped.
          <DateTimePicker
            key={picker}
            value={occurred || new Date()}
            mode={picker}
            display={picker === "date" ? "inline" : "spinner"}
            maximumDate={picker === "date" ? new Date() : undefined}
            style={picker === "time" ? s.timeSpinner : undefined}
            themeVariant="light"
            onChange={(_event: any, d?: Date) => d && setDate(d)}
          />
        )}
        {/* T1.9CK: the choice is kept as you turn the wheel; «Lagre» says so (was «Lukk»). */}
        <Button label={t("picker.save")} variant="brand" onPress={() => setPicker(null)} />
      </BottomSheet>

      <ConfirmSheet
        visible={limitSheet}
        title={t("report.create.report.limit.reached")}
        body={t("register.limitTestBody")}
        confirmLabel={t("report.create.create.anyway")}
        cancelLabel={t("common.cancel")}
        onCancel={() => setLimitSheet(false)}
        onConfirm={() => {
          setLimitSheet(false);
          void submit(true);
        }}
      />
      <ConfirmSheet
        visible={!!imageRetry}
        title={t("report.create.the.report.was.saved")}
        body={t("report.create.the.image.could.not.be.uploaded.3")}
        confirmLabel={t("report.create.try.image.again")}
        cancelLabel={t("register.continueWithoutPhoto")}
        busy={saving}
        onCancel={() => {
          const id = imageRetry?.reportId;
          const orgName = imageRetry?.base ? chosenOrg?.name : undefined;
          setImageRetry(null);
          if (id) void finish(id, orgName);
        }}
        onConfirm={() => void retryImages()}
      />
    </View>
  );
}

const s = StyleSheet.create({
  labelList: { marginTop: 4, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, overflow: "hidden" },
  labelItem: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: "center", borderTopWidth: 1, borderTopColor: theme.colors.divider },
  labelMain: { fontSize: 15, fontWeight: "700", color: theme.colors.text },
  // T1.9AI: photo suggestion
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 10 },
  photoAiBox: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "#F1F5F9", gap: 8 },
  photoAiTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  photoAiSuggestion: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE", gap: 10 },
  photoHeld: { opacity: 0.5 },
  photoMissing: { backgroundColor: theme.colors.divider },
  photoHeldBadge: { position: "absolute", left: 6, bottom: 6, borderRadius: 10, padding: 3, backgroundColor: "rgba(15,23,42,0.75)" },
  photoExtras: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE", gap: 8 },
  photoExtrasLoading: { marginTop: 10, gap: 8 },
  sizeChips: { marginBottom: 8 },
  photoAiThumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: "#E5E7EB" },
  photoAiLabel: { fontSize: 12, fontWeight: "800", color: "#1D4ED8", letterSpacing: 0.5, textTransform: "uppercase" },
  photoAiItem: { fontSize: 18, fontWeight: "900", color: theme.colors.text },
  photoAiMeta: { fontSize: 14, fontWeight: "600", color: "#1E3A8A" },
  photoAiButtons: { flexDirection: "row", gap: 8 },
  photoAiButton: { flex: 1, minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: "#BFDBFE", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  photoAiButtonPrimary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  photoAiButtonText: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  photoAiButtonPrimaryText: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
  photoAiUnsure: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FCD34D", gap: 8 },
  photoAiUnsureTitle: { fontSize: 16, fontWeight: "900", color: "#78350F" },
  photoAiUnsureBody: { fontSize: 14, fontWeight: "600", color: "#78350F" },
  fromPhoto: { fontSize: 13, fontWeight: "700", color: "#1D4ED8" },
  // T1.9AJ
  petRow: { flexDirection: "row", gap: 10 },
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  center: { alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 18, padding: 16, gap: 12 },
  cardMissing: { borderColor: theme.tone.warning.border, borderWidth: 2 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: { width: 26, height: 26, borderRadius: 999, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  h2: { flex: 1, fontSize: 17, fontWeight: "900", color: theme.colors.text },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photo: { width: 84, height: 84, borderRadius: 14, backgroundColor: "#E5E7EB" },
  photoRemove: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  photoAdd: {
    width: 84,
    height: 84,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#94A3B8",
    backgroundColor: theme.colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  // T1.9FA: full width and centred, so Android does not clip bold text («Ta», «Albu») on some phones.
  photoAddText: { width: "100%", paddingHorizontal: 4, textAlign: "center", fontSize: 12, fontWeight: "800", color: theme.colors.text },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: "800", color: theme.colors.text },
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
  hits: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 14, overflow: "hidden" },
  hit: { paddingHorizontal: 14, paddingVertical: 11, minHeight: 44, justifyContent: "center" },
  hitBorder: { borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  hitName: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  selected: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, backgroundColor: theme.colors.bg },
  selectedName: { fontSize: 16, fontWeight: "900", color: theme.colors.text },
  itemHint: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE" },
  itemHintText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: "#1E3A8A" },
  muted: { fontSize: 14, fontWeight: "600", color: theme.colors.textSecondary },
  mutedSmall: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: theme.colors.textSecondary },
  // T1.9BP: the keys nudge stands out a little, so it is noticed.
  eggNudge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.tone.info.bg,
  },
  eggNudgeText: { fontSize: 14, fontWeight: "800", color: theme.tone.info.fg },
  linkButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { fontSize: 15, fontWeight: "800", color: theme.colors.primary, textDecorationLine: "underline" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchOn: { borderWidth: 3, borderColor: "#2563EB" },
  swatchText: { fontSize: 14, fontWeight: "900" },
  swatchMore: { width: 98, backgroundColor: theme.colors.card },
  swatchMoreText: { fontSize: 13, fontWeight: "800", color: theme.colors.text },
  twoCols: { flexDirection: "row", gap: 10 },
  pick: { flex: 1, justifyContent: "center" },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeSpinner: { height: 216, alignSelf: "stretch" },
  pickText: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.fieldBorder,
    backgroundColor: theme.colors.card,
    justifyContent: "center",
  },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipDisabled: { opacity: 0.4 },
  chipText: { fontSize: 14, fontWeight: "800", color: theme.colors.text },
  chipStrong: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipStrongText: { color: "#FFFFFF", fontWeight: "900" },
  chipTextOn: { color: "#FFFFFF" },
  notice: { marginTop: 0 },
  orgSegment: { flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 4, borderRadius: 14, backgroundColor: theme.colors.chipBg },
  orgOption: { flexGrow: 1, flexBasis: 120, minHeight: 44, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  orgOptionOn: { backgroundColor: theme.colors.primary },
  orgOptionText: { fontSize: 15, fontWeight: "700", color: theme.colors.textSecondary },
  orgOptionTextOn: { color: "#FFFFFF", fontWeight: "800" },
  divider: { height: 1, backgroundColor: theme.colors.border },
  mapBox: { height: 180, borderRadius: 14, overflow: "hidden", backgroundColor: "#E0E7EF" },
  mapHint: { position: "absolute", left: 10, top: 10, maxWidth: "80%", backgroundColor: theme.colors.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  mapPill: { position: "absolute", right: 10, bottom: 10, backgroundColor: theme.colors.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  mapPillText: { fontSize: 13, fontWeight: "800", color: theme.colors.text },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  optionOn: { borderWidth: 2, borderColor: theme.colors.primary, backgroundColor: theme.colors.bg },
  radio: { width: 22, height: 22, borderRadius: 999, borderWidth: 2, borderColor: "#94A3B8" },
  radioOn: { borderWidth: 7, borderColor: theme.colors.primary },
  optionTitle: { fontSize: 15, fontWeight: "900", color: theme.colors.text },
  bottom: { padding: 16, paddingBottom: 28, gap: 8, backgroundColor: theme.colors.card, borderTopWidth: 1, borderTopColor: theme.colors.border },
  missing: { fontSize: 13, fontWeight: "700", color: theme.tone.warning.fg },
});
