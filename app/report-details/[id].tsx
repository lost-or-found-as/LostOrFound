// app/report-details/[id].tsx
// Saksdetaljer. T1.9G: the top (photo, title, badges, reward) is unchanged; below it a
// "Neste steg" card says what to do now, then Detaljer, Område, the area-alert offer and one
// Aktivitet timeline. Case actions (edit, extend, close, delete) live in the ⋯ menu.
import { rewardCurrencyOf } from "../../src/lib/rewardCurrency";
import { requireAccount } from "../../src/ui/AccountRequired";
import { SkeletonDetail, SkeletonList } from "../../src/ui/Skeleton";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { shareUrls, startSharing, stopSharing } from "../../src/lib/reportShare";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, Circle } from "react-native-maps";
import { APP_MAP_TYPE } from "../../src/lib/mapStyle";
import { areasRegion, SearchAreaShapes, usableAreas } from "../../src/ui/SearchAreaShapes";
import ImageViewing from "react-native-image-viewing";
import { API_BASE_URL } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import { useI18n } from "../../src/i18n/I18nProvider";
import { theme } from "../../src/ui/theme";
import { categoryName } from "../../src/i18n/catalog";
import { fetchGeoAlertStatus } from "../../src/lib/reportCommerce";
import {
  classifyAreaAlertError,
  deriveAreaAlertView,
  type AreaAlertErrorInfo,
  type GeoAlertStatus,
} from "../../src/lib/areaAlertStatus";
import { AreaAlertServiceCard } from "../../src/ui/AreaAlertServiceCard";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { formatDate, formatDistance, formatLocalizedDateTime, formatMoney, formatTimeAgo } from "../../src/i18n/formatters";
import { LongTermSheet } from "../../src/ui/LongTermSheet";
import { useReactivationPrice } from "../../src/lib/useReactivationPrice";
import { useStorePrice } from "../../src/lib/useStorePrice";
import { WithdrawalConsent } from "../../src/ui/WithdrawalConsent";
import { STORED_MONEY_CURRENCY } from "../../src/lib/market";
import { reportDescriptionText } from "../../src/lib/reportDescription";
import { caseColors, caseTitle } from "../../src/lib/caseDisplay";
import { userErrorMessage, withTestCode } from "../../src/lib/userError";
import {
  canBuyLongTerm,
  canExtendFound,
  canExtendLost,
  closeReportRequest,
  deleteReportRequest,
  extendFoundRequest,
  isReportClosed,
  isReportExpired,
  extendLostRequest,
  reportDaysLeft,
} from "../../src/lib/reportLifecycle";
import {
  activityTarget,
  activityText,
  EMPTY_ACTIVITY,
  stepEyebrowKey,
  fetchReportActivity,
  nextStep,
  reactivationAction,
  type ActivityEvent,
  type ReportActivity,
} from "../../src/lib/reportActivity";
import { BottomSheet, Button, ConfirmSheet, IconButton, InfoButton, SCORE_LABEL_KEYS, ScreenHeader, scoreLevel } from "../../src/ui/kit";
import { custodyText } from "../../src/lib/custodyDisplay";
import { isAnimal } from "../../src/lib/registerForm";
import { PetSightingsCard } from "../../src/ui/PetSightingsCard";
import { PetSearchTips } from "../../src/ui/PetSearchTips";
import { WhereElseCard } from "../../src/ui/WhereElseCard";
import { CaseStatsCard } from "../../src/ui/CaseStatsCard";
import { LiveActivityCard } from "../../src/ui/LiveActivityCard";
import { SolvedCelebration } from "../../src/ui/SolvedCelebration";
import { maybeAskForReview, REVIEW_DELAY_MS } from "../../src/lib/reviewPrompt";
import { PushAskSheet } from "../../src/ui/PushAskSheet";
import { ShareCaseSheet } from "../../src/ui/ShareCaseSheet";
import { lossConfirmationLines, shareLossConfirmation } from "../../src/lib/lossConfirmation";
import { reachOffer } from "../../src/lib/areaVisibility";
import type { TranslationKey } from "../../src/i18n/locales/en";

type D = {
  report: any;
  images: any[];
  entitlements: any[];
  geo_alert_campaigns: any[];
  confirmed_matches: any[];
  last_messages: any[];
  observations: any[];
};

type Confirm = "close" | "delete" | "extend" | "reactivate" | null;

function Screen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, created, updated, action } = useLocalSearchParams<{ id: string; created?: string; updated?: string; action?: string }>();
  // T1.9BC: a short confirmation after «Lagre endringer».
  const [updatedOpen, setUpdatedOpen] = useState(updated === "1");
  const { language, t } = useI18n();
  const reactivationPrice = useReactivationPrice();
  // T1.9GE: the store's price for an extension in the user's country (catalog price until it answers).
  const reactivationStorePrice = useStorePrice(reactivationPrice ? "REPORT_REACTIVATION" : null);
  const [data, setData] = useState<D | null>(null);
  const [activity, setActivity] = useState<ReportActivity>(EMPTY_ACTIVITY);
  const [loading, setLoading] = useState(true);
  const [viewer, setViewer] = useState(false);
  const [loadError, setLoadError] = useState<AreaAlertErrorInfo | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoAlertStatus | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [longTermOpen, setLongTermOpen] = useState(false);
  // T1.9AK: share link and poster.
  const [shareBusy, setShareBusy] = useState(false);
  // T1.9GT: «Bekreftelse på tap» for the insurance company.
  const [lossBusy, setLossBusy] = useState(false);
  const [lossError, setLossError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  // T1.9CJ: the share sheet (Facebook first) and its addresses.
  const [shareSheet, setShareSheet] = useState<{ page: string; card: string; poster: string; story: string } | null>(null);
  // T1.9R: consent before a paid extension (reset each time the sheet opens).
  const [consent, setConsent] = useState(false);
  useEffect(() => setConsent(false), [confirm]);
  // T1.9N: right after registration the case opens with a confirmation and the first matches.
  const [createdOpen, setCreatedOpen] = useState(created === "1");
  // T1.9CG: after the confirmation closes, ask once to turn on notices (signed-in owner only).
  const justCreated = useRef(created === "1").current;
  const [liveAuto, setLiveAuto] = useState(false);
  const [activityReady, setActivityReady] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      // T1.9U: the report, its timeline and the area-alert status load together, and the screen
      // shows when all three are in. Before, the timeline came after the screen, so a historic
      // case showed "Mistet for lenge siden? Gjør saken historisk" for a few seconds.
      const activityPromise = fetchReportActivity(String(id)).catch(() => EMPTY_ACTIVITY);
      const geoPromise = fetchGeoAlertStatus(String(id)).catch(() => null);
      if (!quiet) setLoading(true);
      setLoadError(null);
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        if (!token) throw new Error("AUTH_REQUIRED");
        const r = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(String(id))}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const j = await r.json();
        if (!r.ok) throw Object.assign(new Error(j?.error || `HTTP_${r.status}`), { status: r.status });
        setData(j);
      } catch (e: any) {
        // T1.8E.5I: shown in the screen with a retry, never as a native dialog.
        if (!quiet) setLoadError(classifyAreaAlertError(e));
      }
      // The timeline is extra: the case still shows when it cannot be loaded.
      const [nextActivity, nextGeo] = await Promise.all([activityPromise, geoPromise]);
      setActivity(nextActivity);
      setActivityReady(true);
      setGeoStatus(nextGeo);
      if (!quiet) setLoading(false);
    },
    [id],
  );

  // Reload on focus so new matches, messages and a finished area-alert order show up after
  // returning from the match list, the chat or the order screen.
  const loadedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      void load(loadedOnce.current);
      loadedOnce.current = true;
    }, [load]),
  );

  // T1.9BO: «Ligner» on a match preview lands here with action=activate and opens the way back
  // to an active case (30 more days, a historic case, or a found case extended).
  const activateHandled = useRef(false);
  useEffect(() => {
    if (action !== "activate" || activateHandled.current || !data?.report || !activityReady) return;
    activateHandled.current = true;
    const how = reactivationAction(data.report, activity.summary);
    if (how === "extendLost") setConfirm("reactivate");
    else if (how === "extendFound") setConfirm("extend");
    else if (how === "longTerm") setLongTermOpen(true);
  }, [action, data, activity, activityReady]);

  const geoView = useMemo(() => deriveAreaAlertView(geoStatus), [geoStatus]);
  const imgs = useMemo(
    () => (data?.images || []).filter((x) => x.signed_url).map((x) => ({ uri: String(x.signed_url) })),
    [data],
  );

  const header = (
    <>
      <Stack.Screen options={{ headerShown: false, title: t("caseDetail.case.details"), headerBackTitle: "" }} />
      <ScreenHeader
        title={t("caseDetail.case.details")}
        onBack={() => router.back()}
        right={
          data ? (
            <IconButton icon="ellipsis-horizontal" label={t("caseDetail.menu.label")} onPress={() => setMenuOpen(true)} />
          ) : undefined
        }
      />
    </>
  );

  if (loading)
    return (
      <View style={s.safe}>
        {header}
        <SkeletonDetail label={t("caseDetail.loadingReport")} />
      </View>
    );

  if (!data)
    return (
      <View style={s.safe}>
        {header}
        <View style={s.errorWrap}>
          {loadError && loadError.kind !== "notAvailable" && loadError.kind !== "unknown" ? (
            <InlineNotice
              tone={loadError.kind === "auth" ? "info" : "warning"}
              icon={loadError.kind === "network" ? "wifi-outline" : loadError.kind === "auth" ? "lock-closed-outline" : "cloud-offline-outline"}
              title={
                loadError.kind === "network" ? t("errors.networkTitle") : loadError.kind === "auth" ? t("errors.authTitle") : t("errors.serviceTitle")
              }
              body={withTestCode(
                loadError.kind === "network" ? t("errors.networkBody") : loadError.kind === "auth" ? t("errors.authBody") : t("errors.serviceBody"),
                loadError.code,
              )}
              actionLabel={loadError.retryable ? t("errors.retry") : undefined}
              onAction={() => void load()}
            />
          ) : (
            <InlineNotice
              tone="info"
              icon="document-text-outline"
              title={t("caseDetail.case.unavailable")}
              body={withTestCode(t("caseDetail.could.not.load.case"), loadError?.code)}
              actionLabel={t("errors.retry")}
              onAction={() => void load()}
            />
          )}
        </View>
      </View>
    );

  const r = data.report;
  const lost = String(r.type).toUpperCase() === "LOST";
  const closed = isReportClosed(r);
  const expired = isReportExpired(r);
  const daysLeft = reportDaysLeft(r);
  const title = caseTitle(r, language) || t("caseDetail.item");
  const longTermUntil = lost && !closed ? activity.summary.longTermUntil : null;
  const statusLabel = closed
    ? t("cases.closed")
    : longTermUntil
      ? t("caseDetail.historicUntil", { date: formatDate(longTermUntil, language) })
      : expired
      ? t("cases.expired")
      : daysLeft != null
        ? t("cases.active.days.left", { count: daysLeft })
        : t("caseDetail.active");
  const radius = Number(r.radius_m || r.search_radius_m || r.area_radius_m || r.location_radius_m || 0);
  // The whole circle fits on the small map (about 2.6 radii across), never closer than before.
  const radiusDelta = Math.min(2, Math.max(0.02, (radius * 2.6) / 111320));
  // T1.9BH: a lost case drawn as places, routes or areas shows them, not one circle.
  const areas = lost ? usableAreas((r as any).search_areas) : [];
  const areasMapRegion = areas.length ? areasRegion(areas) : null;
  const colors = caseColors(r, language);
  const category = categoryName(r.category, language);
  const description = reportDescriptionText(r.description);
  const showAreaAlert = lost && r.lat != null && r.lng != null && !closed;
  // T1.9AL: a lost animal gets "Sist sett" and the area alert as the first suggestion.
  const animal = isAnimal(r.category, r.subcategory_key);
  const step = nextStep(r, activity.summary, Date.now(), { petAreaAlert: animal && showAreaAlert && geoView.kind === "none" });
  const stepParams = step.dateIso ? { ...step.params, date: formatDate(step.dateIso, language) } : step.params;
  const timeline = activity.events.filter((e) => e.type !== "CREATED").length > 0 ? activity.events : [];

  const openAreaAlert = () =>
    router.push({
      pathname: "/geo-alert-create",
      params: { reportId: r.id, title, lat: String(r.lat), lng: String(r.lng) },
    });
  // T1.9AM: «Synlig i nærheten» – the cheaper option without push.
  const openVisibility = () =>
    router.push({
      pathname: "/area-visibility-create",
      params: { reportId: r.id, title, lat: String(r.lat), lng: String(r.lng) },
    });
  const offer = reachOffer(geoStatus);
  // The pet suggestion above already holds the area-alert button.
  const offerAlert = offer.alert && step.kind !== "petAreaAlert";
  const showReach = showAreaAlert && !expired && (offer.visibility || offerAlert || !!offer.visibleUntil);
  const openMatches = () => router.push({ pathname: "/match", params: { reportId: r.id } });
  const openChat = (matchId: string) => router.push(`/chat/${matchId}`);
  // T1.9BC: editing uses the same form as a new case.
  const editReport = () => router.push({ pathname: "/(report)/register", params: { editReportId: r.id } });
  // T1.9AK: a lost, open case can be shared as a page and a poster.
  // T1.9BR: a found animal too (picture, kind, area and date only).
  const canShare = (lost || animal) && !closed && !expired;
  // T1.9CJ: a solved case can share the good news («Kom hjem»).
  const solved = closed && !!(r as any).solved_at;
  const canShareHome = (lost || animal) && solved;
  const shareCase = async (kind: "link" | "poster") => {
    setShareError(null);
    setShareBusy(true);
    try {
      const token = r.share_token || (await startSharing(String(r.id)));
      if (!r.share_token) setData((prev) => (prev ? { ...prev, report: { ...prev.report, share_token: token } } : prev));
      const urls = shareUrls(token, language, solved);
      if (kind === "poster") await WebBrowser.openBrowserAsync(urls.poster);
      else setShareSheet(urls);
    } catch (e) {
      setShareError(userErrorMessage(e, t, "caseDetail.share.failed", "report.share"));
    } finally {
      setShareBusy(false);
    }
  };
  const endSharing = async () => {
    setShareError(null);
    setShareBusy(true);
    try {
      await stopSharing(String(r.id));
      setData((prev) => (prev ? { ...prev, report: { ...prev.report, share_token: null } } : prev));
    } catch (e) {
      setShareError(userErrorMessage(e, t, "caseDetail.share.failed", "report.share.stop"));
    } finally {
      setShareBusy(false);
    }
  };

  const runStepAction = () => {
    if (step.action === "openChat" && activity.summary.chatMatchId) openChat(activity.summary.chatMatchId);
    else if (step.action === "openMatches") openMatches();
    else if (step.action === "extendLost") setConfirm("reactivate");
    else if (step.action === "extendFound") setConfirm("extend");
    else if (step.action === "longTerm") setLongTermOpen(true);
    else if (step.action === "areaAlert") openAreaAlert();
  };

  const openEvent = (event: ActivityEvent) => {
    const target = activityTarget(event);
    if (!target) return;
    if (target.kind === "chat") openChat(target.id);
    else if (target.kind === "observation") router.push(`/observation/${target.id}`);
    else openMatches();
  };

  const runConfirm = async () => {
    const kind = confirm;
    if (!kind) return;
    setBusy(true);
    setActionError(null);
    try {
      if (kind === "delete") {
        await deleteReportRequest(r.id);
        setConfirm(null);
        router.back();
        return;
      }
      if (kind === "close") await closeReportRequest(r.id);
      else if (kind === "extend") await extendFoundRequest(r.id);
      else if (kind === "reactivate") await extendLostRequest(r.id);
      setConfirm(null);
      await load(true);
    } catch (e) {
      setConfirm(null);
      const fallback =
        kind === "delete"
          ? "cases.delete.failed.body"
          : kind === "close"
            ? "cases.could.not.close.case"
            : kind === "extend"
              ? "cases.could.not.extend"
              : "cases.reactivation.failed";
      setActionError(userErrorMessage(e, t, fallback, `caseDetail.${kind}`));
    } finally {
      setBusy(false);
    }
  };

  // Close the menu first; iOS cannot open the next sheet while one is still closing.
  const fromMenu = (action: () => void) => {
    setMenuOpen(false);
    setTimeout(action, 350);
  };
  const menuItems: { key: string; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; hint?: string; onPress: () => void; danger?: boolean }[] = [];
  if (!closed) menuItems.push({ key: "edit", icon: "create-outline", label: t("caseDetail.menu.edit"), onPress: () => fromMenu(editReport) });
  if (canExtendFound(r))
    menuItems.push({
      key: "extend",
      icon: "time-outline",
      label: t("caseDetail.menu.extend"),
      hint: t("cases.extended.count", { count: Number(r.extension_count || 0) }),
      onPress: () => fromMenu(() => setConfirm("extend")),
    });
  if (canExtendLost(r, activity.summary))
    menuItems.push({
      key: "reactivate",
      icon: "refresh-outline",
      label: expired ? t("cases.reactivate.30.days") : t("caseDetail.next.extendLost"),
      hint: t("caseDetail.extensionNumber", { count: activity.summary.paidExtensions + 1 }),
      onPress: () => fromMenu(() => setConfirm("reactivate")),
    });
  if (canBuyLongTerm(r))
    menuItems.push({
      key: "longTerm",
      icon: "hourglass-outline",
      label: longTermUntil ? t("caseDetail.menu.renewLongTerm") : t("caseDetail.menu.makeHistoric"),
      hint: longTermUntil ? t("caseDetail.historicUntil", { date: formatDate(longTermUntil, language) }) : t("caseDetail.menu.makeHistoricHint"),
      onPress: () => fromMenu(() => setLongTermOpen(true)),
    });
  if (!closed && !(lost && expired))
    menuItems.push({
      key: "close",
      icon: "checkmark-circle-outline",
      label: lost ? t("caseDetail.menu.closeLost") : t("caseDetail.menu.closeFound"),
      onPress: () => fromMenu(() => setConfirm("close")),
    });
  menuItems.push({ key: "delete", icon: "trash-outline", label: t("caseDetail.menu.delete"), danger: true, onPress: () => fromMenu(() => setConfirm("delete")) });
  // T1.9FC: edit, extend and solved also as buttons at the bottom, only those that can be used now
  // (the same rules as the menu). Share, poster and delete stay under ⋯; no buttons, no bar.
  const barActions: { key: string; label: string; primary?: boolean; onPress: () => void }[] = [];
  for (const item of menuItems) {
    if (item.key === "edit") barActions.push({ key: item.key, label: t("caseDetail.action.edit"), onPress: editReport });
    else if (item.key === "extend") barActions.push({ key: item.key, label: t("caseDetail.action.extend"), onPress: () => setConfirm("extend") });
    else if (item.key === "reactivate") barActions.push({ key: item.key, label: t("caseDetail.action.extend"), onPress: () => setConfirm("reactivate") });
    else if (item.key === "close")
      barActions.push({ key: item.key, label: lost ? t("caseDetail.action.solved") : t("caseDetail.action.handedOver"), primary: true, onPress: () => setConfirm("close") });
  }

  const confirmCopy: Record<Exclude<Confirm, null>, { title: string; body: string; label: string; destructive?: boolean }> = {
    close: {
      title: lost ? t("caseDetail.confirm.closeLostTitle") : t("cases.close.case"),
      body: t("cases.the.case.stays.in.my.cases.but.it.will.no.longer.be.used.for.new.match"),
      label: t("cases.close.case.2"),
    },
    delete: {
      title: t("cases.delete.case"),
      body: t("cases.the.case.is.removed.from.your.account.immediately.for.security.and.fra"),
      label: t("cases.delete"),
      destructive: true,
    },
    extend: {
      title: t("caseDetail.confirm.extendFoundTitle"),
      body: t("cases.keep.the.report.active.for.up.to.30.more.days.found.reports.can.remain"),
      label: t("cases.extend"),
    },
    reactivate: {
      title: expired ? t("cases.reactivate.lost.report") : t("caseDetail.confirm.extendTitle"),
      body: [
        t("caseDetail.extendLostBody", { count: activity.summary.paidExtensions + 1 }),
        reactivationPrice == null
          ? null
          : `${t("areaAlertCreate.priceLabel")}: ${reactivationPrice === 0 ? t("areaAlertCreate.pilotFree") : reactivationStorePrice?.priceString ?? formatMoney(reactivationPrice, STORED_MONEY_CURRENCY, language)}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      label: t("caseDetail.next.extendLost"),
    },
  };
  const current = confirm ? confirmCopy[confirm] : null;

  return (
    <View style={s.safe}>
      {header}
      <ScrollView contentContainerStyle={s.content}>
        {/* Top of the case: unchanged in T1.9G. */}
        <View style={s.hero}>
          {imgs[0] ? (
            <Pressable onPress={() => setViewer(true)} accessibilityRole="imagebutton" accessibilityLabel={t("caseDetail.tap.to.enlarge")}>
              <Image source={imgs[0]} style={s.heroImage} />
            </Pressable>
          ) : null}
          <View style={s.badges}>
            <Text style={[s.badge, lost ? s.badgeLost : s.badgeFound]}>{lost ? t("caseDetail.lost") : t("caseDetail.found")}</Text>
            <Text style={[s.badge, longTermUntil ? s.badgeHistoric : closed || expired ? s.badgeMuted : s.badgeActive]}>{statusLabel}</Text>
          </View>
          <Text style={s.title}>{title}</Text>
          <Text style={s.meta}>{[r.location_label, r.occurred_at ? formatLocalizedDateTime(r.occurred_at, language) : ""].filter(Boolean).join(" · ")}</Text>
          {Number(r.reward_ore) > 0 && (
            <Text style={s.reward}>
              {t("caseDetail.reward")}: {formatMoney(Number(r.reward_ore) / 100, rewardCurrencyOf(r as any), language)}
            </Text>
          )}
        </View>

        {/* T1.9BT/T1.9CU: a lost pet on the lock screen, on by itself right after it is reported */}
        {lost && animal && !closed && !expired && (
          <LiveActivityCard reportId={String(r.id)} autoStart={justCreated} onAutoStarted={() => setLiveAuto(true)} />
        )}

        {!!actionError && (
          <InlineNotice tone="warning" icon="alert-circle-outline" title={t("caseDetail.actionFailed")} body={actionError} style={s.notice} />
        )}

        {updatedOpen && (
          <InlineNotice
            tone="success"
            icon="checkmark-circle-outline"
            title={t("report.create.case.updated")}
            body={t("report.create.the.report.has.been.updated.matches")}
            style={s.notice}
            actionLabel={t("common.close")}
            onAction={() => {
              setUpdatedOpen(false);
              router.setParams({ updated: undefined });
            }}
          />
        )}
        {/* T1.9AY: hidden after reports from several people. */}
        {!!r.hidden_at && (
          <InlineNotice tone="warning" icon="eye-off-outline" title={t("caseDetail.hiddenTitle")} body={t("caseDetail.hiddenBody")} style={s.notice} />
        )}
        {/* T1.9AZ: a photo held by the check is shown to the owner only. */}
        {(data?.images || []).some((x: any) => x?.moderation_status === "HELD") && (
          <InlineNotice tone="info" icon="image-outline" title={t("caseDetail.imageHeldTitle")} body={t("caseDetail.imageHeldBody")} style={s.notice} />
        )}

        {/* Neste steg */}
        <View style={[s.step, step.tone === "dark" ? s.stepDark : s.stepPlain]}>
          <Text style={[s.stepEyebrow, step.tone === "dark" && s.onDarkMuted]}>{t(stepEyebrowKey(step))}</Text>
          <Text style={[s.stepTitle, step.tone === "dark" && s.onDark]}>{t(step.titleKey, stepParams)}</Text>
          <Text style={[s.stepBody, step.tone === "dark" && s.onDarkSoft]}>{t(step.bodyKey, stepParams)}</Text>
          {step.kind === "matches" && (
            <View style={s.chips}>
              {activity.summary.strongMatches > 0 && (
                <Text style={[s.chip, s.chipStrong]}>{t("caseDetail.next.strongCount", { count: activity.summary.strongMatches })}</Text>
              )}
              {activity.summary.possibleMatches - activity.summary.strongMatches > 0 && (
                <Text style={[s.chip, s.chipPossible]}>
                  {t("caseDetail.next.otherCount", { count: activity.summary.possibleMatches - activity.summary.strongMatches })}
                </Text>
              )}
            </View>
          )}
          {step.action && step.actionKey && (
            <Button
              label={t(step.actionKey)}
              onPress={runStepAction}
              variant={step.tone === "dark" ? "neutral" : "primary"}
              style={s.stepButton}
            />
          )}
        </View>

        {/* Detaljer */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={s.h2}>{t("caseDetail.detailsTitle")}</Text>
            {!closed && (
              <Pressable onPress={editReport} accessibilityRole="button" hitSlop={8} style={s.linkButton}>
                <Text style={s.link}>{t("caseDetail.menu.edit")}</Text>
              </Pressable>
            )}
          </View>
          <Row label={t("caseDetail.object")} value={[title, category].filter(Boolean).join(" · ")} />
          <Row label={t("caseDetail.color")} value={colors} />
          <Row label={t("caseDetail.brand")} value={r.brand} />
          {/* T1.9AW */}
          <Row label={t("caseDetail.size")} value={r.item_size} />
          {/* T1.9AJ: pets */}
          <Row label={t("caseDetail.pet.name")} value={r.pet_name} />
          <Row label={t("caseDetail.pet.breed")} value={r.pet_breed} />
          <Row
            label={t("caseDetail.pet.temperament")}
            value={r.pet_temperament === "SHY" || r.pet_temperament === "CALM" ? t(`caseDetail.pet.${r.pet_temperament}` as TranslationKey) : null}
          />
          <Row label={t("custody.label")} value={custodyText(r.custody, r.custody_place, t, { animal })} />
          {!!description && (
            <>
              <View style={s.divider} />
              <Text style={s.description}>{description}</Text>
            </>
          )}
        </View>

        {/* T1.9DL: last 7 days, numbers only */}
        {!closed && <CaseStatsCard reportId={String(r.id)} lost={lost} onShare={canShare ? () => void shareCase("link") : undefined} />}

        {/* T1.9BR: how to search for this kind of animal, with a checklist */}
        {lost && animal && !closed && (
          <PetSearchTips
            reportId={String(r.id)}
            petName={r.pet_name ?? null}
            subcategoryKey={r.subcategory_key ?? null}
            onPoster={canShare ? () => void shareCase("poster") : undefined}
          />
        )}

        {/* T1.9DK: where else to ask, for lost items (animals have the tips above) */}
        {lost && !animal && !closed && <WhereElseCard subcategoryKey={r.subcategory_key ?? null} lat={r.lat ?? null} lng={r.lng ?? null} />}

        {/* T1.9AL: Sist sett */}
        {lost && animal && (
          <PetSightingsCard
            reportId={String(r.id)}
            petName={r.pet_name ?? null}
            refreshKey={activity.events[0]?.at ?? null}
            onOpenObservation={(observationId) => router.push(`/observation/${observationId}`)}
            onAddTip={
              closed
                ? undefined
                : () =>
                    router.push({
                      pathname: "/sighting-add",
                      params: { reportId: String(r.id), title, lat: String(r.lat ?? ""), lng: String(r.lng ?? "") },
                    })
            }
          />
        )}

        {/* T1.9CJ: the good news, once the case is solved */}
        {canShareHome && (
          <View style={s.card}>
            <Text style={s.h2}>{t("caseDetail.shareHome.title")}</Text>
            <Text style={s.shareBody}>{t("caseDetail.shareHome.body")}</Text>
            <Button label={t("caseDetail.shareHome.button")} variant="brand" busy={shareBusy} onPress={() => void shareCase("link")} />
            {!!shareError && <InlineNotice tone="warning" title={shareError} style={s.notice} />}
          </View>
        )}

        {/* T1.9AK: share link and poster */}
        {canShare && (
          <View style={s.card}>
            <Text style={s.h2}>{t("caseDetail.share.title")}</Text>
            <Text style={s.shareBody}>{t(lost ? "caseDetail.share.body" : "caseDetail.share.bodyFound")}</Text>
            <View style={s.shareButtons}>
              <Pressable accessibilityRole="button" disabled={shareBusy} style={[s.shareButton, shareBusy && s.shareBusy]} onPress={() => void shareCase("link")}>
                <Ionicons name="share-outline" size={18} color={theme.colors.text} />
                <Text style={s.shareButtonText}>{t("caseDetail.share.link")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={shareBusy} style={[s.shareButton, shareBusy && s.shareBusy]} onPress={() => void shareCase("poster")}>
                <Ionicons name="print-outline" size={18} color={theme.colors.text} />
                <Text style={s.shareButtonText}>{t("caseDetail.share.poster")}</Text>
              </Pressable>
            </View>
            {!!r.share_token && (
              <Pressable accessibilityRole="button" disabled={shareBusy} style={s.linkButton} onPress={() => void endSharing()}>
                <Text style={s.link}>{t("caseDetail.share.stop")}</Text>
              </Pressable>
            )}
            {!!shareError && <InlineNotice tone="warning" title={shareError} style={s.notice} />}
          </View>
        )}

        {/* T1.9GT: a confirmation of the loss for the insurance company (lost items, not animals) */}
        {lost && !animal && (
          <View style={s.card}>
            <Text style={s.h2}>{t("lossConfirmation.cardTitle")}</Text>
            <Text style={s.shareBody}>{t("lossConfirmation.cardBody")}</Text>
            <Button
              label={t("lossConfirmation.button")}
              variant="secondary"
              busy={lossBusy}
              onPress={async () => {
                setLossError(null);
                setLossBusy(true);
                try {
                  const email = (await supabase.auth.getSession()).data.session?.user?.email ?? null;
                  const lines = lossConfirmationLines(
                    r as any,
                    { item: title, colors, brand: (r as any).brand, description: reportDescriptionText(r.description), email },
                    t as any,
                    (iso) => formatLocalizedDateTime(iso, language),
                  );
                  const ok = await shareLossConfirmation(lines, t("lossConfirmation.title"), String(r.id), imgs[0]?.uri);
                  if (!ok) setLossError(t("lossConfirmation.needsUpdate"));
                } catch {
                  setLossError(t("lossConfirmation.failed"));
                } finally {
                  setLossBusy(false);
                }
              }}
            />
            {!!lossError && <InlineNotice tone="warning" title={lossError} style={s.notice} />}
          </View>
        )}

        {/* Område */}
        {r.lat != null && r.lng != null && (
          <View style={s.card}>
            <Text style={s.h2}>{t("caseDetail.area")}</Text>
            <MapView userInterfaceStyle="light" mapType={APP_MAP_TYPE}
              style={s.map}
              initialRegion={areasMapRegion ?? { latitude: Number(r.lat), longitude: Number(r.lng), latitudeDelta: radiusDelta, longitudeDelta: radiusDelta }}
              scrollEnabled={false}
            >
              {areasMapRegion ? <SearchAreaShapes areas={areas} /> : <Marker coordinate={{ latitude: Number(r.lat), longitude: Number(r.lng) }} />}
              {!areasMapRegion && radius > 0 && (
                <Circle
                  center={{ latitude: Number(r.lat), longitude: Number(r.lng) }}
                  radius={radius}
                  strokeColor="#2563EB"
                  fillColor="rgba(37,99,235,.10)"
                />
              )}
            </MapView>
            {!!r.location_label && <Text style={s.place}>{r.location_label}</Text>}
            {areasMapRegion ? (
              <Text style={s.muted}>{t("caseDetail.areasCount", { count: areas.length })}</Text>
            ) : (
              radius > 0 && <Text style={s.muted}>{t("caseDetail.areaRadius", { radius: formatDistance(radius, language, t) })}</Text>
            )}
          </View>
        )}

        {/* Varsle folk i nærheten */}
        {showAreaAlert && geoView.kind !== "none" && <AreaAlertServiceCard view={geoView} onSendNew={openAreaAlert} />}
        {/* T1.9AM: Få flere til å se etter – «Synlig i nærheten» or an area alert. */}
        {showReach && (
          <View style={s.card}>
            <View style={s.cardHeader}>
              <Text style={s.h2}>{t("caseDetail.reach.title")}</Text>
              <InfoButton title={t("info.areaAlert.title")} body={t("info.areaAlert.body")} label={t("info.areaAlert.label")} bordered={false} />
            </View>
            {offer.visibleUntil ? (
              <View style={s.reachLive}>
                <Ionicons name="eye-outline" size={18} color={theme.tone.success.icon} />
                <Text style={s.reachLiveText}>{t("caseDetail.reach.visibleUntil", { date: formatDate(offer.visibleUntil, language) })}</Text>
              </View>
            ) : (
              <Text style={s.muted}>{t("caseDetail.reach.body")}</Text>
            )}
            {offer.visibility && (
              <Pressable accessibilityRole="button" onPress={openVisibility} style={({ pressed }) => [s.reachOption, s.reachOptionMain, pressed && s.pressed]}>
                <View style={[s.reachIcon, { backgroundColor: theme.tone.info.bg }]}>
                  <Ionicons name="list-outline" size={20} color={theme.tone.info.icon} />
                </View>
                <View style={s.reachText}>
                  <Text style={s.reachTitle}>{t("caseDetail.reach.visibilityTitle")}</Text>
                  <Text style={s.reachBody}>{t("caseDetail.reach.visibilityBody")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
              </Pressable>
            )}
            {offerAlert && (
              <Pressable accessibilityRole="button" onPress={openAreaAlert} style={({ pressed }) => [s.reachOption, pressed && s.pressed]}>
                <View style={[s.reachIcon, { backgroundColor: theme.tone.error.bg }]}>
                  <Ionicons name="notifications-outline" size={20} color={theme.tone.error.icon} />
                </View>
                <View style={s.reachText}>
                  <Text style={s.reachTitle}>{t("caseDetail.reach.alertTitle")}</Text>
                  <Text style={s.reachBody}>{t("caseDetail.reach.alertBody")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
              </Pressable>
            )}
            <Text style={s.reachFoot}>{t("caseDetail.reach.priceNote")}</Text>
          </View>
        )}

        {/* Aktivitet */}
        {timeline.length > 0 && (
          <View style={s.card}>
            <Text style={s.h2}>{t("caseDetail.activityTitle")}</Text>
            {timeline.map((event, i) => {
              const text = activityText(event, r.type, { animal, name: r.pet_name });
              const target = activityTarget(event);
              const row = (
                <View style={[s.event, i < timeline.length - 1 && s.eventBorder]}>
                  <View style={[s.dot, text.tone === "new" && s.dotNew]} />
                  <View style={s.eventText}>
                    <Text style={s.eventTitle}>{t(text.key, text.params)}</Text>
                    <Text style={s.eventTime}>{formatTimeAgo(event.at, t, "long")}</Text>
                  </View>
                  {target && <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />}
                </View>
              );
              return target ? (
                <Pressable key={`${event.type}-${event.at}-${i}`} onPress={() => openEvent(event)} accessibilityRole="button">
                  {row}
                </Pressable>
              ) : (
                <View key={`${event.type}-${event.at}-${i}`}>{row}</View>
              );
            })}
          </View>
        )}
      </ScrollView>
      {barActions.length > 0 && (
        <View style={[s.actionBar, { paddingBottom: 12 + insets.bottom }]}>
          {barActions.map((a) => (
            <Button
              key={a.key}
              label={a.label}
              variant={a.primary ? undefined : "neutral"}
              disabled={busy}
              onPress={a.onPress}
              style={s.actionButton}
            />
          ))}
        </View>
      )}
      {/* T1.9FE: confetti for every solved case (paws for an animal), once per case on this phone. */}
      <SolvedCelebration caseId={solved ? String(r.id) : null} animal={animal} />
      <ReviewAsk active={lost && solved} />

      <BottomSheet visible={menuOpen} onClose={() => setMenuOpen(false)} accessibilityLabel={t("common.cancel")}>
        <Text style={s.sheetTitle} numberOfLines={2}>
          {title}
        </Text>
        <View>
          {menuItems.map((item) => (
            <React.Fragment key={item.key}>
              {item.danger && <View style={s.divider} />}
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [s.menuItem, pressed && s.menuItemPressed]}
                onPress={item.onPress}
              >
                <Ionicons name={item.icon} size={22} color={item.danger ? theme.colors.dangerStrong : theme.colors.text} />
                <View style={s.menuText}>
                  <Text style={[s.menuLabel, item.danger && s.menuDanger]}>{item.label}</Text>
                  {!!item.hint && <Text style={s.menuHint}>{item.hint}</Text>}
                </View>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
        <Button label={t("common.cancel")} variant="neutral" onPress={() => setMenuOpen(false)} />
      </BottomSheet>

      <ConfirmSheet
        visible={!!current}
        title={current?.title ?? ""}
        body={current?.body}
        confirmLabel={current?.label ?? ""}
        cancelLabel={t("common.cancel")}
        destructive={current?.destructive}
        busy={busy}
        confirmDisabled={confirm === "reactivate" && !consent}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runConfirm()}
      >
        {confirm === "reactivate" && <WithdrawalConsent checked={consent} onChange={setConsent} />}
      </ConfirmSheet>

      <ShareCaseSheet
        visible={!!shareSheet}
        onClose={() => setShareSheet(null)}
        pageUrl={shareSheet?.page ?? ""}
        cardUrl={shareSheet?.card ?? ""}
        storyUrl={shareSheet?.story ?? ""}
        home={solved}
        message={t(solved ? "caseDetail.shareHome.message" : lost ? "caseDetail.share.message" : "caseDetail.share.messageFound", { title })}
        onPoster={!solved && shareSheet ? () => void WebBrowser.openBrowserAsync(shareSheet.poster) : undefined}
      />

      <PushAskSheet ready={justCreated && !createdOpen && !viewer && !!data} item={data ? title.toLowerCase() : undefined} />

      <BottomSheet
        visible={createdOpen && activityReady}
        onClose={() => {
          setCreatedOpen(false);
          router.setParams({ created: undefined });
        }}
        accessibilityLabel={t("common.close")}
      >
        <View style={s.createdIcon}>
          <Ionicons name="checkmark" size={28} color={theme.tone.success.icon} />
        </View>
        <View style={s.createdHead}>
          <Text style={s.createdTitle} accessibilityRole="header">
            {lost ? t("caseDetail.created.title") : t("caseDetail.created.titleFound")}
          </Text>
          <Text style={s.muted}>{[title, r.location_label].filter(Boolean).join(" · ")}</Text>
        </View>
        {liveAuto && (
          <InlineNotice
            tone="success"
            icon="phone-portrait-outline"
            title={t("liveActivity.autoTitle")}
            body={t("liveActivity.autoOn")}
            style={s.createdNotice}
          />
        )}
        {activity.summary.possibleMatches > 0 ? (
          <InlineNotice
            tone="info"
            icon="search-outline"
            title={t("caseDetail.created.matches", { count: activity.summary.possibleMatches })}
            body={
              activity.summary.bestScore != null
                ? t("caseDetail.created.best", { level: t(SCORE_LABEL_KEYS[scoreLevel(activity.summary.bestScore)]) })
                : undefined
            }
            style={s.createdNotice}
          />
        ) : (
          <InlineNotice
            tone="info"
            icon="notifications-outline"
            title={t("caseDetail.created.noneTitle")}
            body={lost ? t("caseDetail.created.noneBodyLost") : t("caseDetail.created.noneBodyFound")}
            style={s.createdNotice}
          />
        )}
        {activity.summary.possibleMatches > 0 && (
          <Button
            label={t("caseDetail.created.seeMatches")}
            onPress={() => {
              setCreatedOpen(false);
              router.setParams({ created: undefined });
              openMatches();
            }}
          />
        )}
        <Button
          label={t("caseDetail.created.goToCase")}
          variant={activity.summary.possibleMatches > 0 ? "neutral" : "primary"}
          onPress={() => {
            setCreatedOpen(false);
            router.setParams({ created: undefined });
          }}
        />
        {/* T1.9BK/T1.9BM: both ways to reach people nearby, as plain buttons so neither is missed. */}
        {activity.summary.possibleMatches === 0 && showAreaAlert && (
          <View style={s.createdReach}>
            <Text style={s.createdReachTitle}>{t("caseDetail.created.reachTitle")}</Text>
            <Button
              label={t("caseDetail.created.areaAlert")}
              variant="secondary"
              onPress={() => {
                setCreatedOpen(false);
                router.setParams({ created: undefined });
                openAreaAlert();
              }}
            />
            {offer.visibility && (
              <Button
                label={t("caseDetail.created.visibilityOnlyButton")}
                variant="neutral"
                onPress={() => {
                  setCreatedOpen(false);
                  router.setParams({ created: undefined });
                  openVisibility();
                }}
              />
            )}
          </View>
        )}
      </BottomSheet>

      <LongTermSheet
        visible={longTermOpen}
        reportId={String(r.id)}
        onClose={() => setLongTermOpen(false)}
        onDone={() => {
          setLongTermOpen(false);
          void load(true);
        }}
      />

      <ImageViewing images={imgs} imageIndex={0} visible={viewer && imgs.length > 0} onRequestClose={() => setViewer(false)} />
    </View>
  );
}

function Row({ label, value }: { label: string; value: any }) {
  if (value == null || String(value).trim() === "") return null;
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{String(value)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  errorWrap: { padding: 16 },
  loadingContent: { padding: 16 },
  loadingCard: {
    height: 92,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  loadingText: { marginTop: 10, color: theme.colors.textSecondary, fontWeight: "700" },
  loadingBlock: { height: 120, borderRadius: 18, backgroundColor: "#E9EEF5", marginBottom: 12 },
  loadingHero: { height: 210 },
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 14 },
  hero: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    ...theme.shadow.card,
  },
  heroImage: { width: "100%", height: 220, borderRadius: 15, backgroundColor: "#E2E8F0" },
  badges: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: "hidden", fontWeight: "900", fontSize: 13 },
  badgeLost: { backgroundColor: "#FFF1F2", color: "#BE123C" },
  badgeFound: { backgroundColor: "#EFF6FF", color: "#1E3A8A" },
  badgeActive: { backgroundColor: "#ECFDF5", color: "#15803D" },
  badgeMuted: { backgroundColor: "#F1F5F9", color: theme.colors.textSecondary },
  badgeHistoric: { backgroundColor: "#EDE9FE", color: "#4C1D95" },
  title: { marginTop: 13, fontSize: 26, fontWeight: "900", color: theme.colors.text },
  meta: { marginTop: 6, color: theme.colors.textSecondary, fontWeight: "700", lineHeight: 20 },
  reward: {
    marginTop: 12,
    alignSelf: "flex-start",
    padding: 8,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#FFFBEB",
    color: "#92400E",
    fontWeight: "900",
  },
  notice: { marginTop: 0 },
  step: { borderRadius: 18, padding: 16, gap: 8 },
  stepDark: { backgroundColor: theme.colors.primary },
  stepPlain: { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  stepEyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", color: theme.colors.textSecondary },
  stepTitle: { fontSize: 19, fontWeight: "900", color: theme.colors.text },
  stepBody: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.textSecondary },
  onDark: { color: "#FFFFFF" },
  onDarkSoft: { color: "#E5E7EB" },
  onDarkMuted: { color: "#CBD5E1" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: "hidden", fontSize: 12, fontWeight: "800" },
  chipStrong: { backgroundColor: theme.score.excellent.bg, color: theme.score.excellent.fg },
  chipPossible: { backgroundColor: theme.score.possible.bg, color: theme.score.possible.fg },
  stepButton: { marginTop: 4 },
  // T1.9AM
  reachLive: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: theme.tone.success.bg, borderRadius: 12, padding: 10 },
  reachLiveText: { flex: 1, fontSize: 14, fontWeight: "800", color: theme.tone.success.fg },
  reachOption: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, minHeight: 64 },
  reachOptionMain: { borderWidth: 2, borderColor: theme.colors.primary },
  reachIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  reachText: { flex: 1, gap: 2 },
  reachTitle: { fontSize: 15, fontWeight: "900", color: theme.colors.text },
  reachBody: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: theme.colors.textSecondary },
  reachFoot: { fontSize: 12, lineHeight: 17, fontWeight: "600", color: theme.colors.textSecondary },
  pressed: { opacity: 0.7 },
  card: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    gap: 10,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 },
  h2: { fontSize: 17, fontWeight: "900", color: theme.colors.text },
  linkButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  // T1.9AK
  shareBody: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.textSecondary },
  shareButtons: { flexDirection: "row", gap: 10 },
  shareButton: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  shareButtonText: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  shareBusy: { opacity: 0.6 },
  link: { fontSize: 15, fontWeight: "800", color: theme.colors.primary },
  row: { flexDirection: "row", gap: 12 },
  label: { width: 96, color: theme.colors.textSecondary, fontWeight: "700", fontSize: 14 },
  value: { flex: 1, color: theme.colors.text, fontWeight: "800", fontSize: 14 },
  divider: { height: 1, backgroundColor: theme.colors.border, marginVertical: 4 },
  description: { fontSize: 14, lineHeight: 21, fontWeight: "600", color: "#334155" },
  map: { height: 170, borderRadius: 14, overflow: "hidden" },
  place: { fontSize: 15, fontWeight: "800", color: theme.colors.text },
  muted: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.textSecondary },
  event: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 44 },
  eventBorder: { borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  dot: { width: 10, height: 10, borderRadius: 999, backgroundColor: "#CBD5E1" },
  dotNew: { backgroundColor: theme.colors.unread },
  eventText: { flex: 1, gap: 2 },
  eventTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.text },
  eventTime: { fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  actionBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    backgroundColor: theme.colors.card,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  actionButton: { flex: 1 },
  sheetTitle: { fontSize: 18, fontWeight: "900", color: theme.colors.text },
  menuItem: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 12, paddingHorizontal: 4 },
  menuItemPressed: { backgroundColor: theme.colors.divider },
  menuText: { flex: 1, gap: 2 },
  menuLabel: { fontSize: 16, fontWeight: "800", color: theme.colors.text },
  menuHint: { fontSize: 13, fontWeight: "600", color: theme.colors.textSecondary },
  menuDanger: { color: theme.colors.dangerStrong },
  createdIcon: {
    width: 56,
    height: 56,
    borderRadius: 999,
    backgroundColor: theme.tone.success.bg,
    borderWidth: 1,
    borderColor: theme.tone.success.border,
    alignItems: "center",
    justifyContent: "center",
  },
  createdHead: { gap: 4 },
  createdTitle: { fontSize: 22, fontWeight: "900", color: theme.colors.text },
  createdNotice: { marginTop: 0, marginBottom: 0 },
  createdLink: { alignSelf: "center", minHeight: 44, justifyContent: "center" },
  createdReach: { gap: 8, marginTop: 4 },
  createdReachTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "center" },
  createdLinkMuted: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary, textAlign: "center", textDecorationLine: "underline" },
  createdLinkText: { fontSize: 15, fontWeight: "800", color: theme.colors.text, textDecorationLine: "underline" },
});

// T1.9A: registered accounts only; guests see the account-required screen.
export default requireAccount(Screen);

// T1.9DN: a solved lost case is a happy moment: ask once for a store rating (newer builds only).
function ReviewAsk({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => void maybeAskForReview(), REVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active]);
  return null;
}
