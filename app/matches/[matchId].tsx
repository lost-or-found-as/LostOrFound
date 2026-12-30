// app/matches/[matchId].tsx
// T1.9F: match details. Shows both sides' photos, how the cases compare, the reward and the
// owner's message, and the next step: the owner confirms (chat opens) or says "Not mine".
// The finder waits until the owner has confirmed.
import { rewardCurrencyOf } from "../../src/lib/rewardCurrency";
import { requireAccount } from "../../src/ui/AccountRequired";
import { SkeletonDetail, SkeletonList } from "../../src/ui/Skeleton";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import ImageViewing from "react-native-image-viewing";
import { API_BASE_URL } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import { getLastSeenMap } from "../../src/lib/unread";
import { useAuth } from "../../src/contexts/AuthContext";
import { shortPlace } from "../../src/lib/places";
import { useI18n } from "../../src/i18n/I18nProvider";
import type { TranslationKey } from "../../src/i18n/locales/en";
import { codedError, userErrorMessage } from "../../src/lib/userError";
import { colorName, itemName } from "../../src/i18n/catalog";
import {
  formatDistance,
  formatLocalizedDateTime,
  formatMoney,
} from "../../src/i18n/formatters";
import { STORED_MONEY_CURRENCY } from "../../src/lib/market";
import { caseTitle } from "../../src/lib/caseDisplay";
import { reportDescriptionText, reportSecondaryColor } from "../../src/lib/reportDescription";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { ContentReportButton } from "../../src/ui/ContentReportButton";
import { theme } from "../../src/ui/theme";
import {
  Button,
  ConfirmSheet,
  InfoButton,
  ScoreBadge,
  ScoreLevelsExplained,
  ScreenHeader,
  scoreLevel,
} from "../../src/ui/kit";
import { custodyText } from "../../src/lib/custodyDisplay";
import {
  CLAIM_DETAIL_MAX,
  claimDetailReady,
  claimTurnedDown,
  decideClaim,
  sendClaim,
  type ClaimDecision,
  type MatchClaim,
} from "../../src/lib/matchClaims";
import type { Lang } from "../../src/i18n/languages";

type Reason = { k: string; v: any };
type ReportFull = {
  id: string;
  user_id: string;
  type: "LOST" | "FOUND";
  category?: string;
  subcategory_key?: string;
  subcategory_custom?: string | null;
  title?: string;
  description?: string | null;
  color?: string | null;
  secondary_color?: string | null;
  brand?: string | null;
  // T1.9AW
  item_size?: string | null;
  occurred_at?: string | null;
  created_at?: string;
  lat?: number | null;
  lng?: number | null;
  reward_ore?: number | null;
  reward_currency?: string | null;
  custody?: string | null;
  custody_place?: string | null;
  location_label?: string | null;
  radius_m?: number | null;
  search_radius_m?: number | null;
  area_radius_m?: number | null;
  location_radius_m?: number | null;
  report_images?: { id: any; path: string; sort_order: number }[];
};
type MatchFull = {
  id: string;
  score: number;
  status: "NEW" | "SEEN" | "DISMISSED" | "CONFIRMED";
  reasons: Reason[];
  lost: ReportFull;
  found: ReportFull;
  // T1.9BO: the own case has expired; the other side's text and exact place are left out.
  preview_only?: boolean;
  // T1.9GU: the AI comparison of the photos of two animal cases (a hint only; null when not shown).
  photo_similarity?: "HIGH" | "SOME" | "LOW" | null;
};
type LastMsg = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };
type Mark = "good" | "partial" | "bad" | "unknown";
type CompareRow = { key: string; labelKey: TranslationKey; value: string; mark: Mark; hint?: string };

const reasonVal = (reasons: Reason[] | undefined, key: string) => (reasons ?? []).find((r) => r?.k === key)?.v;

function radiusOf(rep?: ReportFull | null) {
  for (const raw of [rep?.radius_m, rep?.search_radius_m, rep?.area_radius_m, rep?.location_radius_m]) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function titleCase(s?: string | null) {
  const v = String(s ?? "").trim();
  if (!v) return "";
  return v
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function colorsOf(rep: ReportFull) {
  return [rep.color, reportSecondaryColor(rep)].map((c) => String(c ?? "").trim().toLowerCase()).filter(Boolean);
}

// The rows of "How the cases compare". Each row says what was compared and how well it fits.
function compareRows(m: MatchFull, language: Lang, t: (k: TranslationKey, p?: any) => string): CompareRow[] {
  const rows: CompareRow[] = [];
  // T1.9GU: the photo comparison of two animal cases comes first. «Ligner lite» is grey, not red:
  // another angle or light easily gives a wrong answer.
  const photoLevel = m.photo_similarity;
  if (photoLevel === "HIGH" || photoLevel === "SOME" || photoLevel === "LOW") {
    rows.push({
      key: "photos",
      labelKey: "matchDetail.compare.photos",
      value: `${t(photoLevel === "HIGH" ? "matchDetail.compare.photosHigh" : photoLevel === "SOME" ? "matchDetail.compare.photosSome" : "matchDetail.compare.photosLow")} · ${t("matchDetail.compare.photosAi")}`,
      mark: photoLevel === "HIGH" ? "good" : photoLevel === "SOME" ? "partial" : "unknown",
      hint: t("matchDetail.compare.photosHint"),
    });
  }
  // T1.9V: both sides gave the same private identifier. The number itself is never shown.
  if ([1, "1"].includes(reasonVal(m.reasons, "identifier_match") as any)) {
    rows.push({
      key: "identifier",
      labelKey: "matchDetail.compare.identifier",
      value: t("matchDetail.compare.identifierSame"),
      mark: "good",
    });
  }
  const lostItem = itemName(m.lost.subcategory_key, language, m.lost.category);
  const foundItem = itemName(m.found.subcategory_key, language, m.found.category);
  const level = Number(reasonVal(m.reasons, "object_match_level"));
  const sameItem = !!lostItem && lostItem.toLowerCase() === foundItem.toLowerCase();
  if (lostItem || foundItem) {
    rows.push({
      key: "item",
      labelKey: "matchDetail.compare.item",
      value: sameItem
        ? t("matchDetail.compare.sameType", { item: lostItem })
        : `${lostItem || t("matchDetail.compare.notGiven")} ↔ ${foundItem || t("matchDetail.compare.notGiven")}`,
      mark: sameItem || level >= 3 ? "good" : level === 2 ? "partial" : "bad",
    });
  }

  const lostColors = colorsOf(m.lost);
  const foundColors = colorsOf(m.found);
  const shared = lostColors.find((c) => foundColors.includes(c));
  if (lostColors.length || foundColors.length) {
    rows.push({
      key: "color",
      labelKey: "matchDetail.compare.color",
      value: shared
        ? colorName(shared, language)
        : `${lostColors[0] ? colorName(lostColors[0], language) : t("matchDetail.compare.notGiven")} ↔ ${
            foundColors[0] ? colorName(foundColors[0], language) : t("matchDetail.compare.notGiven")
          }`,
      mark: shared ? "good" : lostColors.length && foundColors.length ? "bad" : "unknown",
    });
  }

  const lostBrand = titleCase(m.lost.brand);
  const foundBrand = titleCase(m.found.brand);
  if (lostBrand || foundBrand) {
    const same = !!lostBrand && lostBrand === foundBrand;
    rows.push({
      key: "brand",
      labelKey: "matchDetail.compare.brand",
      value: same
        ? lostBrand
        : lostBrand && foundBrand
          ? `${lostBrand} ↔ ${foundBrand}`
          : t("matchDetail.compare.brandOneSide", { brand: lostBrand || foundBrand }),
      mark: same ? "good" : lostBrand && foundBrand ? "bad" : "unknown",
    });
  }

  // T1.9AW: size is shown, never scored; a difference stays neutral (people often remember it wrong).
  const lostSize = String(m.lost.item_size ?? "").trim();
  const foundSize = String(m.found.item_size ?? "").trim();
  if (lostSize || foundSize) {
    const norm = (v: string) => v.replace(/\s+/g, "").toUpperCase();
    const same = !!lostSize && !!foundSize && norm(lostSize) === norm(foundSize);
    rows.push({
      key: "size",
      labelKey: "matchDetail.compare.size",
      value: same
        ? lostSize
        : lostSize && foundSize
          ? `${lostSize} ↔ ${foundSize}`
          : t("matchDetail.compare.sizeOneSide", { size: lostSize || foundSize }),
      mark: same ? "good" : "unknown",
    });
  }

  const tt = (k: TranslationKey, p?: any) => t(k, p);
  const dist = Number(reasonVal(m.reasons, "distance_m"));
  const radius = radiusOf(m.lost);
  const inside =
    [true, "true", 1, "1"].includes(reasonVal(m.reasons, "within_radius") ?? reasonVal(m.reasons, "inside_area")) ||
    (Number.isFinite(dist) && radius != null && dist <= radius);
  if (inside || Number.isFinite(dist)) {
    rows.push({
      key: "place",
      labelKey: "matchDetail.compare.place",
      value: inside
        ? t("matchDetail.within.selected.area")
        : t("matchDetail.compare.distanceFromLost", { distance: formatDistance(dist, language, tt) }),
      mark: inside ? "good" : dist <= 3000 ? "partial" : "bad",
    });
  }

  const days = Number(reasonVal(m.reasons, "days_apart"));
  if (Number.isFinite(days)) {
    const whole = Math.round(Math.abs(days));
    rows.push({
      key: "time",
      labelKey: "matchDetail.compare.time",
      value: whole === 0 ? t("matchDetail.compare.sameDay") : t("matchDetail.compare.daysBetween", { count: whole }),
      mark: whole <= 3 ? "good" : whole <= 14 ? "partial" : "bad",
    });
  }
  return rows;
}

const MARK_ICON: Record<Mark, { name: React.ComponentProps<typeof Ionicons>["name"]; color: string; labelKey: TranslationKey }> = {
  good: { name: "checkmark", color: "#166534", labelKey: "matchDetail.compare.markGood" },
  partial: { name: "remove", color: "#B45309", labelKey: "matchDetail.compare.markPartial" },
  unknown: { name: "help", color: "#475569", labelKey: "matchDetail.compare.markUnknown" },
  bad: { name: "close", color: "#B91C1C", labelKey: "matchDetail.compare.markBad" },
};

async function signedUrls(paths: string[], token: string): Promise<Record<string, string>> {
  const r = await fetch(`${API_BASE_URL}/storage/signed-download-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ paths }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(codedError(String(data?.error || "SIGNED_URLS_FAILED")), { status: r.status });
  return (data?.urls ?? {}) as Record<string, string>;
}

function MatchDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { language, t } = useI18n();
  const params = useLocalSearchParams<{ matchId?: string | string[] }>();
  const matchId = useMemo(() => (Array.isArray(params?.matchId) ? params.matchId[0] : params?.matchId), [params?.matchId]);

  const [match, setMatch] = useState<MatchFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});
  const [lastMsg, setLastMsg] = useState<LastMsg | null>(null);
  const [unread, setUnread] = useState(false);
  // T1.9O: "Bekreft treff" confirms at once (the hint above the buttons explains what happens);
  // "Ikke min" still asks first.
  const [sheet, setSheet] = useState<null | "dismiss" | "flag">(null);
  // T1.9GK: claim before the chat opens (server T1.9GJ decides when it is needed).
  const [claimRequired, setClaimRequired] = useState(false);
  const [claim, setClaim] = useState<MatchClaim | null>(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimText, setClaimText] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<{ images: { uri: string }[]; index: number } | null>(null);
  const lastSeenRef = useRef<Record<string, string>>({});

  const computeUnread = useCallback(
    (msg: LastMsg | null) => {
      if (!user?.id || !matchId || !msg) return false;
      const seen = lastSeenRef.current[matchId];
      return msg.sender_id !== user.id && (!seen || new Date(msg.created_at) > new Date(seen));
    },
    [user?.id, matchId],
  );

  const fetchLastMessage = useCallback(async () => {
    if (!matchId) return;
    lastSeenRef.current = await getLastSeenMap();
    const { data } = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, created_at")
      .eq("conversation_id", matchId)
      .order("created_at", { ascending: false })
      .limit(1);
    const m = data && data[0] ? (data[0] as any as LastMsg) : null;
    setLastMsg(m);
    setUnread(computeUnread(m));
  }, [matchId, computeUnread]);

  const fetchMatch = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw codedError("LOGIN_REQUIRED");
      const r = await fetch(`${API_BASE_URL}/matches/${matchId}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(codedError(String(data?.error || "MATCH_LOAD_FAILED")), { status: r.status });
      const m: MatchFull = data.match;
      setMatch(m);
      setClaimRequired(!!data.claim_required);
      setClaim((data.claim as MatchClaim | null) ?? null);
      const load = async (rep: ReportFull) => {
        const paths = (rep?.report_images ?? []).slice(0, 10).map((x) => x.path).filter(Boolean);
        if (!paths.length) return;
        try {
          const map = await signedUrls(paths, token);
          const urls = paths.map((p) => map[p]).filter(Boolean) as string[];
          if (urls.length) setThumbs((prev) => ({ ...prev, [rep.id]: urls }));
        } catch (e) {
          console.warn("[match-detail] signed urls failed", e);
        }
      };
      await Promise.allSettled([load(m.lost), load(m.found)]);
      await fetchLastMessage();
    } catch (e) {
      setLoadError(userErrorMessage(e, t, "matchDetail.unknown.error", "match.detail"));
    } finally {
      setLoading(false);
    }
  }, [matchId, fetchLastMessage, t]);

  useEffect(() => {
    void fetchMatch();
  }, [fetchMatch]);

  useFocusEffect(
    useCallback(() => {
      void fetchLastMessage();
      return () => {};
    }, [fetchLastMessage]),
  );

  useEffect(() => {
    if (!matchId || !user?.id) return;
    const channel = supabase
      .channel(`realtime:match-detail:${matchId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${matchId}` },
        (payload: any) => {
          const msg = payload?.new as LastMsg | undefined;
          if (!msg) return;
          setLastMsg(msg);
          setUnread(computeUnread(msg));
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [matchId, user?.id, computeUnread]);

  const setStatus = async (status: "CONFIRMED" | "DISMISSED") => {
    if (!matchId) return;
    setBusy(true);
    setActionError(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw codedError("LOGIN_REQUIRED");
      const r = await fetch(`${API_BASE_URL}/matches/${matchId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(codedError(String(data?.error || "MATCH_STATUS_FAILED")), { status: r.status });
      setSheet(null);
      if (status === "CONFIRMED") {
        router.push(`/chat/${matchId}`);
      }
      await fetchMatch();
    } catch (e: any) {
      setSheet(null);
      // T1.9GK: the server wants a description first (e.g. this screen was opened before it was on).
      if (status === "CONFIRMED" && e?.code === "CLAIM_REQUIRED") {
        setClaimRequired(true);
        openClaim();
        return;
      }
      setActionError(userErrorMessage(e, t, "matchDetail.unknown.error", "match.status"));
    } finally {
      setBusy(false);
    }
  };

  // T1.9GK: the owner confirms. With a claim needed, the description sheet opens instead.
  const openClaim = () => {
    setClaimError(null);
    setClaimText("");
    setClaimOpen(true);
  };
  const confirmAsOwner = () => {
    if (claimRequired) openClaim();
    else void setStatus("CONFIRMED");
  };
  const submitClaim = async () => {
    if (!matchId || !claimDetailReady(claimText)) return;
    setClaimBusy(true);
    setClaimError(null);
    try {
      const r = await sendClaim(matchId, claimText);
      setClaim(r.claim);
      setClaimOpen(false);
    } catch (e: any) {
      // Not needed after all (switched off): confirm the old way.
      if (e?.code === "CLAIM_NOT_NEEDED") {
        setClaimOpen(false);
        setClaimRequired(false);
        await setStatus("CONFIRMED");
        return;
      }
      setClaimError(userErrorMessage(e, t, "claim.err.failed", "match.claim"));
    } finally {
      setClaimBusy(false);
    }
  };
  // T1.9GK: the finder answers the owner's description.
  const decide = async (decision: ClaimDecision) => {
    if (!matchId) return;
    setBusy(true);
    setActionError(null);
    try {
      await decideClaim(matchId, decision);
      setSheet(null);
      if (decision === "APPROVE") router.push(`/chat/${matchId}`);
      await fetchMatch();
    } catch (e) {
      setSheet(null);
      setActionError(userErrorMessage(e, t, "matchDetail.unknown.error", "match.claim"));
    } finally {
      setBusy(false);
    }
  };

  const openInMaps = async (rep: ReportFull) => {
    const lat = Number(rep?.lat);
    const lng = Number(rep?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setActionError(t("matchDetail.map.position.is.missing.for.this.report"));
      return;
    }
    const label = encodeURIComponent(rep.location_label || t("matchDetail.mapPinLabel"));
    const url = Platform.select({
      ios: `http://maps.apple.com/?ll=${lat},${lng}&q=${label}`,
      android: `geo:${lat},${lng}?q=${lat},${lng}(${label})`,
      default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    });
    if (!url) return;
    if (!(await Linking.canOpenURL(url))) {
      setActionError(t("matchDetail.could.not.open.maps.on.this.device"));
      return;
    }
    await Linking.openURL(url);
  };

  const header = (
    <ScreenHeader
      title={t("matchDetail.screenTitle")}
      onBack={() => router.back()}
      right={
        <InfoButton title={t("info.matchLevels.title")} body={t("info.matchLevels.body")} label={t("info.matchLevels.label")}>
          <ScoreLevelsExplained />
        </InfoButton>
      }
    />
  );

  if (loading && !match) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <SkeletonDetail />
      </View>
    );
  }

  if (!match) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <View style={styles.content}>
          <InlineNotice
            tone="error"
            title={loadError ?? t("matchDetail.missing.match")}
            actionLabel={t("errors.retry")}
            onAction={() => void fetchMatch()}
          />
        </View>
      </View>
    );
  }

  const youOwnLost = match.lost?.user_id === user?.id;
  const own = youOwnLost ? match.lost : match.found;
  const other = youOwnLost ? match.found : match.lost;
  const confirmed = match.status === "CONFIRMED";
  const dismissed = match.status === "DISMISSED";
  const level = scoreLevel(Number(match.score || 0));
  const rows = compareRows(match, language, t);
  const ownerMessage = reportDescriptionText(match.lost?.description);
  const finderDescription = reportDescriptionText(match.found?.description);
  const reward = Number(match.lost?.reward_ore || 0);
  const foundPlace = shortPlace(match.found?.location_label);
  // T1.9K: where the found item is now; the hand-in place is shown after confirmation.
  const custody = custodyText(match.found?.custody, match.found?.custody_place, t, { placeHidden: youOwnLost && !confirmed });
  const canOpenMap =
    confirmed && youOwnLost && Number.isFinite(Number(match.found?.lat)) && Number.isFinite(Number(match.found?.lng));

  const sideLabel = (rep: ReportFull) =>
    t("matchDetail.sideLabel", {
      who: rep.user_id === user?.id ? t("matchDetail.your.case") : t("matchDetail.other.party"),
      type: rep.type === "LOST" ? t("common.lost") : t("common.found"),
    });

  const openViewer = (startWith: ReportFull) => {
    const first = thumbs[startWith.id] ?? [];
    const second = thumbs[(startWith.id === own.id ? other : own).id] ?? [];
    const all = [...first, ...second];
    if (!all.length) return;
    setViewer({ images: all.map((uri) => ({ uri })), index: 0 });
  };

  const photo = (rep: ReportFull) => {
    const url = (thumbs[rep.id] ?? [])[0];
    return (
      <Pressable
        style={styles.photoCol}
        onPress={() => openViewer(rep)}
        accessibilityRole="imagebutton"
        accessibilityLabel={t("matchDetail.openPhotos", { side: sideLabel(rep) })}
      >
        {url ? (
          <Image source={{ uri: url }} style={styles.photo} />
        ) : (
          <View style={[styles.photo, styles.photoEmpty]}>
            <Ionicons name="image-outline" size={24} color={theme.colors.textSecondary} />
            <Text style={styles.photoEmptyText}>{t("matchDetail.noImage")}</Text>
          </View>
        )}
        <Text style={[styles.sideLabel, { color: rep.type === "LOST" ? "#92400E" : "#166534" }]}>{sideLabel(rep)}</Text>
      </Pressable>
    );
  };

  const lastLine = lastMsg
    ? t(lastMsg.sender_id === user?.id ? "matchDetail.lastMessageFromYou" : "matchDetail.lastMessageFromOther", {
        message: lastMsg.body.length > 70 ? `${lastMsg.body.slice(0, 67)}…` : lastMsg.body,
      })
    : t("matchDetail.noMessagesYet");

  const preview = !!match.preview_only;
  const showPreviewActions = preview && !dismissed;
  const showOwnerActions = youOwnLost && !confirmed && !dismissed && !preview;
  const showChatAction = confirmed;
  // T1.9GK: where the claim stands for each side.
  const ownerClaimPending = showOwnerActions && claimRequired && claim?.status === "PENDING";
  const ownerClaimTurnedDown = showOwnerActions && claimRequired && claimTurnedDown(claim);
  const finderClaimPending = !youOwnLost && !confirmed && !dismissed && !preview && claim?.status === "PENDING";
  const activateOwnCase = () => router.push({ pathname: "/report-details/[id]", params: { id: own.id, action: "activate" } });

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <ImageViewing
        images={viewer?.images ?? []}
        imageIndex={viewer?.index ?? 0}
        visible={!!viewer}
        onRequestClose={() => setViewer(null)}
        swipeToCloseEnabled
        doubleTapToZoomEnabled
      />
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.badgeRow}>
            <ScoreBadge level={level} />
            <Text style={[styles.status, unread && styles.statusUnread]}>
              {t(
                confirmed
                  ? "match.status.confirmed"
                  : dismissed
                    ? "match.status.dismissed"
                    : match.status === "NEW"
                      ? "match.status.new"
                      : "match.status.seen",
              )}
            </Text>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {caseTitle(other, language)}
          </Text>
          <View style={styles.photos}>
            {photo(own)}
            {photo(other)}
          </View>
          <Text style={styles.hint}>{t("matchDetail.tap.an.image.to.open.all.images.in.one.viewer")}</Text>
        </View>

        {rows.length > 0 && (
          <View style={[styles.card, styles.compareCard]}>
            <Text style={styles.cardTitle}>{t("matchDetail.compare.title")}</Text>
            {rows.map((row, i) => {
              const mark = MARK_ICON[row.mark];
              return (
                <View key={row.key} style={[styles.compareRow, i < rows.length - 1 && styles.compareDivider]}>
                  <Ionicons name={mark.name} size={20} color={mark.color} accessibilityLabel={t(mark.labelKey)} />
                  <Text style={styles.compareLabel}>{t(row.labelKey)}</Text>
                  <View style={styles.flex1}>
                    <Text style={styles.compareValue}>{row.value}</Text>
                    {!!row.hint && <Text style={styles.compareHint}>{row.hint}</Text>}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {(reward > 0 || !!match.found?.occurred_at || !!foundPlace || !!custody || !!ownerMessage || !!finderDescription) && (
          <View style={styles.card}>
            {reward > 0 && (
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t("matchDetail.reward")}</Text>
                <Text style={styles.factValue}>{formatMoney(reward / 100, rewardCurrencyOf(match.lost), language)}</Text>
              </View>
            )}
            {!!match.found?.occurred_at && (
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t("matchDetail.foundAt")}</Text>
                <Text style={styles.factValue}>{formatLocalizedDateTime(match.found.occurred_at, language)}</Text>
              </View>
            )}
            {!!foundPlace && (
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t("matchDetail.place")}</Text>
                <Text style={styles.factValue}>{foundPlace}</Text>
              </View>
            )}
            {!!custody && (
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t("custody.label")}</Text>
                <Text style={styles.factValue}>{custody}</Text>
              </View>
            )}
            {!!ownerMessage && (
              <View style={styles.textBlock}>
                <Text style={styles.factLabel}>{t("matchDetail.message.to.finder")}</Text>
                <Text style={styles.bodyText}>{ownerMessage}</Text>
              </View>
            )}
            {!!finderDescription && (
              <View style={styles.textBlock}>
                <Text style={styles.factLabel}>{t("matchDetail.finderDescription")}</Text>
                <Text style={styles.bodyText}>{finderDescription}</Text>
              </View>
            )}
            {canOpenMap && (
              <Button
                label={t("matchDetail.open.in.maps")}
                variant="secondary"
                onPress={() => void openInMaps(match.found)}
                accessibilityHint={t("matchDetail.you.can.open.the.exact.find.location.in.maps")}
              />
            )}
          </View>
        )}

        {!!actionError && <InlineNotice tone="error" title={actionError} style={styles.noticeTight} />}

        {level === "low" && <InlineNotice tone="info" icon="information-circle-outline" title={t("matchDetail.lowMatchHidden")} style={styles.noticeTight} />}

        {showPreviewActions && (
          <InlineNotice
            tone="warning"
            icon="information-circle-outline"
            title={t("matchDetail.preview.title")}
            body={t("matchDetail.preview.body")}
            style={styles.noticeTight}
          />
        )}
        {showOwnerActions && !claimRequired && (
          <InlineNotice tone="info" icon="chatbubble-outline" title={t("matchDetail.ownerHint")} style={styles.noticeTight} />
        )}
        {showOwnerActions && claimRequired && (
          ownerClaimPending ? (
            <InlineNotice
              tone="info"
              icon="time-outline"
              title={t("claim.owner.pendingTitle")}
              body={t("claim.owner.pendingBody", { detail: claim?.detail ?? "" })}
              style={styles.noticeTight}
            />
          ) : ownerClaimTurnedDown ? (
            <InlineNotice
              tone="warning"
              icon="alert-circle-outline"
              title={t("claim.owner.rejectedTitle")}
              body={t("claim.owner.rejectedBody")}
              style={styles.noticeTight}
            />
          ) : (
            <InlineNotice tone="info" icon="shield-checkmark-outline" title={t("claim.owner.hint")} style={styles.noticeTight} />
          )
        )}
        {finderClaimPending && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("claim.finder.title")}</Text>
            <Text style={styles.claimQuote}>{claim?.detail}</Text>
            <Text style={styles.bodyText}>{t("claim.finder.question")}</Text>
            <Text style={styles.hint}>{t("claim.finder.help")}</Text>
            <Pressable accessibilityRole="button" onPress={() => setSheet("flag")} style={styles.flagLink} disabled={busy}>
              <Ionicons name="flag-outline" size={16} color={theme.colors.textSecondary} />
              <Text style={styles.flagText}>{t("claim.finder.flag")}</Text>
            </Pressable>
          </View>
        )}
        {!youOwnLost && !confirmed && !dismissed && !preview && !finderClaimPending && (
          <InlineNotice
            tone="info"
            icon="time-outline"
            title={t("matchDetail.waiting.for.approval.from.the.owner")}
            body={t("matchDetail.chat.opens.only.when.the.owner.has.confirmed.the")}
            style={styles.noticeTight}
          />
        )}
        {dismissed && (
          <InlineNotice tone="warning" icon="close-circle-outline" title={t("matchDetail.dismissedNotice")} style={styles.noticeTight} />
        )}
        {confirmed && (
          <View style={styles.card}>
            <View style={styles.badgeRow}>
              <Ionicons name="chatbubble-outline" size={18} color={unread ? theme.colors.unread : theme.colors.textSecondary} />
              <Text style={[styles.lastLine, unread && styles.statusUnread]}>{lastLine}</Text>
            </View>
          </View>
        )}

        {/* T1.9EP: report the other side's case (junk photo, a person, personal details). */}
        {!!other?.id && <ContentReportButton reportId={String(other.id)} />}
      </ScrollView>

      {(showOwnerActions || showChatAction || showPreviewActions || finderClaimPending) && (
        <View style={[styles.bar, { paddingBottom: Math.max(16, insets.bottom + 6) }]}>
          {showPreviewActions ? (
            <>
              <Button label={t("matchDetail.notMine")} variant="neutral" onPress={() => setSheet("dismiss")} style={styles.flex1} />
              <Button label={t("matchDetail.preview.activate")} onPress={activateOwnCase} style={styles.flex2} />
            </>
          ) : showOwnerActions ? (
            <>
              <Button label={t("matchDetail.notMine")} variant="neutral" onPress={() => setSheet("dismiss")} style={styles.flex1} />
              <Button
                label={
                  ownerClaimPending
                    ? t("claim.owner.waitingButton")
                    : ownerClaimTurnedDown
                      ? t("claim.owner.tryAgain")
                      : t("matchDetail.confirm.match")
                }
                onPress={confirmAsOwner}
                disabled={ownerClaimPending}
                busy={busy}
                style={styles.flex2}
              />
            </>
          ) : finderClaimPending ? (
            <>
              <Button label={t("claim.finder.no")} variant="neutral" onPress={() => void decide("REJECT")} disabled={busy} style={styles.flex1} />
              <Button label={t("claim.finder.yes")} onPress={() => void decide("APPROVE")} busy={busy} style={styles.flex2} />
            </>
          ) : (
            <Button
              label={unread ? t("matchDetail.open.chat.new.message") : t("matchDetail.open.chat")}
              onPress={() => router.push(`/chat/${match.id}`)}
              style={styles.flex1}
            />
          )}
        </View>
      )}

      <ConfirmSheet
        visible={sheet === "dismiss"}
        title={t("matchDetail.dismissSheet.title")}
        body={t("matchDetail.dismissSheet.body")}
        confirmLabel={t("matchDetail.notMine")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void setStatus("DISMISSED")}
        onCancel={() => setSheet(null)}
        destructive
        busy={busy}
      />
      <ConfirmSheet
        visible={sheet === "flag"}
        title={t("claim.flag.title")}
        body={t("claim.flag.body")}
        confirmLabel={t("claim.finder.flag")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void decide("FLAG")}
        onCancel={() => setSheet(null)}
        destructive
        busy={busy}
      />
      <ConfirmSheet
        visible={claimOpen}
        title={t("claim.sheet.title")}
        body={t(claimTurnedDown(claim) ? "claim.sheet.bodyRetry" : "claim.sheet.body")}
        confirmLabel={t("claim.sheet.send")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void submitClaim()}
        onCancel={() => setClaimOpen(false)}
        confirmDisabled={!claimDetailReady(claimText)}
        busy={claimBusy}
      >
        <TextInput
          value={claimText}
          onChangeText={setClaimText}
          placeholder={t("claim.sheet.placeholder")}
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel={t("claim.sheet.title")}
          style={styles.claimInput}
          multiline
          maxLength={CLAIM_DETAIL_MAX}
        />
        <Text style={styles.hint}>{t("claim.sheet.help")}</Text>
        {!!claimError && <InlineNotice tone="error" title={claimError} style={styles.noticeTight} />}
      </ConfirmSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  muted: { color: theme.colors.textSecondary, fontWeight: "600" },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  card: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  status: { marginLeft: "auto", fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  statusUnread: { color: theme.colors.unread },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.text },
  photos: { flexDirection: "row", gap: 10 },
  photoCol: { flex: 1, gap: 6 },
  photo: { width: "100%", aspectRatio: 1, borderRadius: 12, backgroundColor: "#E2E8F0" },
  photoEmpty: { alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderStyle: "dashed", borderColor: "#CBD5E1", backgroundColor: "#F1F5F9" },
  photoEmptyText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  sideLabel: { fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4 },
  hint: { fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  compareCard: { paddingVertical: 6, gap: 0 },
  cardTitle: { fontSize: 15, fontWeight: "900", color: theme.colors.text, marginTop: 10, marginBottom: 4 },
  compareRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11 },
  compareDivider: { borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  compareLabel: { width: 84, fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary },
  compareValue: { fontSize: 14, fontWeight: "700", color: theme.colors.text },
  // T1.9GU: the note under the photo comparison.
  compareHint: { marginTop: 2, fontSize: 12, color: theme.colors.textSecondary },
  factRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  factLabel: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary },
  factValue: { flexShrink: 1, textAlign: "right", fontSize: 15, fontWeight: "800", color: theme.colors.text },
  textBlock: { gap: 4 },
  bodyText: { fontSize: 15, lineHeight: 21, fontWeight: "500", color: theme.colors.text },
  noticeTight: { marginTop: 0 },
  lastLine: { flex: 1, fontSize: 14, fontWeight: "700", color: theme.colors.text },
  bar: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: theme.colors.card,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  claimQuote: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: theme.colors.text,
    backgroundColor: theme.colors.bg,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.primary,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  flagLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 36 },
  flagText: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary, textDecorationLine: "underline" },
  claimInput: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: theme.colors.fieldBorder,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: theme.colors.text,
    textAlignVertical: "top",
  },
});

// T1.9A: registered accounts only; guests see the account-required screen.
export default requireAccount(MatchDetailsScreen);
