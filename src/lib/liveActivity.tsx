// src/lib/liveActivity.tsx
// T1.9BT: follow a lost case on the lock screen and in the Dynamic Island (iOS 16.2+).
// The server makes every text in the user's language and keeps the activity current with APNs
// pushes; the app only starts and stops it. Everything is guarded: on Android, older iPhones,
// with Live Activities turned off in Settings, or with the server switch off, nothing happens.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createLiveActivity, type LiveActivity, type LiveActivityFactory } from "expo-widgets";
import { HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { activityBackgroundTint, background, clipShape, font, foregroundStyle, frame, lineLimit, monospacedDigit, padding } from "@expo/ui/swift-ui/modifiers";
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";
import { codedError } from "./userError";
import type { Lang } from "../i18n/translate";

/** What the lock screen shows; every text comes ready from the server (server/lib/liveActivities.js). */
export type CaseActivityProps = {
  kicker: string;
  title: string;
  detail: string;
  badge: string;
  sinceLabel: string;
  sinceMs: number;
  ended: boolean;
  url: string;
};

// Runs inside the widget runtime: only Expo UI components and modifiers, no app state or imports
// of our own. The babel plugin turns this function into a string for the widget extension.
// T1.9DC: in our colours: a white card on the lock screen with the logo-blue search tile, blue
// kicker and badge; on the always-black Dynamic Island a lighter blue that reads well on black.
const CaseActivity = (props: CaseActivityProps) => {
  "widget";
  const since = new Date(props.sinceMs);
  const ink = "#0F172A";
  const muted = "#475569";
  const brand = "#3150CD";
  const brandOnBlack = "#8FA6FF";
  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint("#FFFFFF")]}>
        <Image systemName="magnifyingglass" size={20} color="#FFFFFF" modifiers={[frame({ width: 44, height: 44 }), background(brand), clipShape("roundedRectangle", 12)]} />
        <VStack alignment="leading" spacing={3}>
          <Text modifiers={[font({ size: 12, weight: "heavy" }), foregroundStyle(brand)]}>{props.kicker.toUpperCase()}</Text>
          <Text modifiers={[font({ size: 19, weight: "bold" }), foregroundStyle(ink), lineLimit(1)]}>{props.title}</Text>
          <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(muted), lineLimit(1)]}>{props.detail}</Text>
        </VStack>
        <Spacer />
        {props.ended ? null : (
          <VStack alignment="trailing" spacing={4}>
            {props.badge === "0" ? null : (
              <Text modifiers={[font({ size: 14, weight: "heavy" }), foregroundStyle("#FFFFFF"), monospacedDigit(), padding({ horizontal: 9, vertical: 3 }), background(brand), clipShape("capsule")]}>{props.badge}</Text>
            )}
            <Text modifiers={[font({ size: 11, weight: "semibold" }), foregroundStyle(muted)]}>{props.sinceLabel}</Text>
            <Text date={since} dateStyle="relative" modifiers={[font({ size: 15, weight: "bold" }), foregroundStyle(ink), monospacedDigit()]} />
          </VStack>
        )}
      </HStack>
    ),
    compactLeading: <Image systemName="magnifyingglass" color={brandOnBlack} />,
    compactTrailing: <Text modifiers={[font({ size: 14, weight: "bold" }), foregroundStyle(brandOnBlack), monospacedDigit()]}>{props.badge}</Text>,
    minimal: <Image systemName="magnifyingglass" color={brandOnBlack} />,
    expandedLeading: (
      <Text modifiers={[font({ size: 12, weight: "heavy" }), foregroundStyle(brandOnBlack)]}>{props.kicker.toUpperCase()}</Text>
    ),
    expandedTrailing: props.ended ? null : <Text date={since} dateStyle="relative" modifiers={[font({ size: 13, weight: "semibold" }), monospacedDigit()]} />,
    expandedCenter: <Text modifiers={[font({ size: 17, weight: "bold" }), lineLimit(1)]}>{props.title}</Text>,
    expandedBottom: <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle("#D4D4D8"), lineLimit(1)]}>{props.detail}</Text>,
  };
};

const ACTIVITY_NAME = "CaseActivity";
const STORAGE_KEY = "lof.liveActivities.v1"; // { [reportId]: activityId }
// T1.9CU: cases the owner wants on the lock screen. iOS removes an activity after at most 12 hours;
// the next time the app opens it is started again, until the owner turns it off or the case ends.
const WANT_KEY = "lof.liveActivities.want.v1"; // reportId[]

let factory: LiveActivityFactory<CaseActivityProps> | null | undefined;
function getFactory(): LiveActivityFactory<CaseActivityProps> | null {
  if (Platform.OS !== "ios") return null;
  if (factory !== undefined) return factory;
  try {
    factory = createLiveActivity<CaseActivityProps>(ACTIVITY_NAME, CaseActivity);
  } catch (e) {
    console.warn("[live] not available", e);
    factory = null;
  }
  return factory;
}

async function authHeaders() {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw codedError("AUTH_REQUIRED");
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API_BASE_URL}/live-activities${path}`, { ...init, headers: { ...(await authHeaders()), ...(init?.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw codedError(String(j?.error || `HTTP_${r.status}`));
  return j as T;
}

let config: { enabled: boolean; at: number } | null = null;
/** True when this phone can show Live Activities and the server switch is on. */
export async function liveActivitiesAvailable(): Promise<boolean> {
  if (!getFactory()) return false;
  if (config && Date.now() - config.at < 5 * 60 * 1000) return config.enabled;
  try {
    const r = await call<{ enabled: boolean }>("/config");
    config = { enabled: !!r.enabled, at: Date.now() };
  } catch {
    config = { enabled: false, at: Date.now() };
  }
  return config.enabled;
}

async function readMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeMap(map: Record<string, string>) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // A lost map only means the button may show «start» for a running activity.
  }
}

async function readWant(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(WANT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

async function setWanted(reportId: string, wanted: boolean) {
  try {
    const list = (await readWant()).filter((x) => x !== reportId);
    if (wanted) list.push(reportId);
    await AsyncStorage.setItem(WANT_KEY, JSON.stringify(list.slice(-10)));
  } catch {
    // Only means the case is not started again by itself after iOS removes it.
  }
}

function running(): LiveActivity<CaseActivityProps>[] {
  try {
    return getFactory()?.getInstances() ?? [];
  } catch {
    return [];
  }
}

/** The running activity for this case, if any. */
export async function findCaseActivity(reportId: string): Promise<LiveActivity<CaseActivityProps> | null> {
  const map = await readMap();
  const id = map[reportId];
  if (!id) return null;
  const hit = running().find((a) => a.getId() === id) ?? null;
  if (!hit) {
    delete map[reportId];
    await writeMap(map);
  }
  return hit;
}

async function register(reportId: string, activity: LiveActivity<CaseActivityProps>, language: Lang, pushToken: string | null) {
  await call("/register", {
    method: "POST",
    body: JSON.stringify({ reportId, activityId: activity.getId(), pushToken, language }),
  });
}

function watchToken(reportId: string, activity: LiveActivity<CaseActivityProps>, language: Lang) {
  try {
    // iOS may hand out a new token at any time; the server must always have the latest.
    activity.addPushTokenListener((e) => {
      void register(reportId, activity, language, e.pushToken).catch((err) => console.warn("[live] token update failed", err));
    });
  } catch (e) {
    console.warn("[live] token listener failed", e);
  }
}

const starting = new Map<string, Promise<void>>();

/** Starts following the case on the lock screen. Throws a coded error the screen can show. */
export async function startCaseActivity(reportId: string, language: Lang): Promise<void> {
  // Two screens asking at once (or a fast double tap) start one activity, not two.
  const busy = starting.get(reportId);
  if (busy) return busy;
  const run = startOnce(reportId, language).finally(() => starting.delete(reportId));
  starting.set(reportId, run);
  return run;
}

async function startOnce(reportId: string, language: Lang): Promise<void> {
  const f = getFactory();
  if (!f) throw codedError("LIVE_NOT_SUPPORTED");
  const existing = await findCaseActivity(reportId);
  if (existing) return void (await setWanted(reportId, true));
  const { props } = await call<{ props: CaseActivityProps }>(`/case/${encodeURIComponent(reportId)}?lang=${language}`);
  let activity: LiveActivity<CaseActivityProps>;
  try {
    activity = f.start(props, props.url);
  } catch (e) {
    // Turned off in Settings → Lost or Found → Live Activities, or too many running.
    console.warn("[live] start failed", e);
    throw codedError("LIVE_START_FAILED");
  }
  const map = await readMap();
  map[reportId] = activity.getId();
  await writeMap(map);
  await setWanted(reportId, true);
  watchToken(reportId, activity, language);
  const token = await activity.getPushToken().catch(() => null);
  await register(reportId, activity, language, token);
}

/** Stops following the case. */
export async function stopCaseActivity(reportId: string): Promise<void> {
  const activity = await findCaseActivity(reportId);
  const map = await readMap();
  delete map[reportId];
  await writeMap(map);
  await setWanted(reportId, false);
  if (!activity) return;
  const id = activity.getId();
  try {
    await activity.end("immediate");
  } catch (e) {
    console.warn("[live] end failed", e);
  }
  await call("/end", { method: "POST", body: JSON.stringify({ activityId: id }) }).catch(() => undefined);
}

/** After a restart: listen for new tokens again and forget activities iOS has removed. */
export async function resumeCaseActivities(language: Lang): Promise<void> {
  if (!(await liveActivitiesAvailable())) return;
  const map = await readMap();
  const alive = running();
  let changed = false;
  for (const [reportId, activityId] of Object.entries(map)) {
    const activity = alive.find((a) => a.getId() === activityId);
    if (!activity) {
      delete map[reportId];
      changed = true;
      continue;
    }
    watchToken(reportId, activity, language);
    const token = await activity.getPushToken().catch(() => null);
    await register(reportId, activity, language, token).catch(() => undefined);
  }
  if (changed) await writeMap(map);
  // T1.9CU: put wanted cases back on the lock screen after iOS has removed them.
  for (const reportId of await readWant()) {
    if (map[reportId]) continue;
    try {
      await startCaseActivity(reportId, language);
    } catch (e: any) {
      const code = String(e?.code || "");
      if (code === "CASE_NOT_FOLLOWABLE" || code === "REPORT_NOT_FOUND") await setWanted(reportId, false);
    }
  }
}

/** T1.9CU: turns the lock screen on for a lost pet right after it is reported. Never throws. */
export async function autoStartCaseActivity(reportId: string, language: Lang): Promise<boolean> {
  try {
    if (!(await liveActivitiesAvailable())) return false;
    await startCaseActivity(reportId, language);
    return true;
  } catch (e) {
    console.warn("[live] auto start failed", e);
    return false;
  }
}
