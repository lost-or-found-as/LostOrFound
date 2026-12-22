// src/lib/appUpdate.ts
// T1.9FS: tells the user when a newer app build exists. The server says, per platform, which build
// is the newest and which is the oldest that still works (set in Render, no new build needed).
//   older than the newest       → a card on Home with «Update» and «Later» (Later hides it until
//                                 an even newer build comes)
//   older than the oldest working → a full screen with only «Update»
// The build number is the store build (iOS CFBundleVersion, Android versionCode), so testers on
// TestFlight and Play internal testing are told too, although every build is version 1.0.0.
import { useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import * as Application from "expo-application";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "./config";

export type UpdateState = { kind: "none" | "soft" | "forced"; url: string | null; latestBuild: number | null };
type PlatformInfo = { latestBuild: number | null; minBuild: number | null; updateUrl: string | null };

const DISMISSED_KEY = "lof.update.dismissedBuild";
const CHECK_EVERY_MS = 30 * 60 * 1000;
const NONE: UpdateState = { kind: "none", url: null, latestBuild: null };

let current: UpdateState = NONE;
let lastCheck = 0;
let checking: Promise<void> | null = null;
const listeners = new Set<(s: UpdateState) => void>();

function set(next: UpdateState) {
  current = next;
  for (const l of listeners) l(next);
}

/** Pure decision, tested in scripts/test-t1-9fs.js. */
export function decideUpdate(installed: number | null, info: PlatformInfo | null | undefined, dismissedBuild: number | null): UpdateState {
  if (!installed || !info || !info.updateUrl) return NONE;
  if (info.minBuild && installed < info.minBuild) return { kind: "forced", url: info.updateUrl, latestBuild: info.latestBuild };
  if (info.latestBuild && installed < info.latestBuild && dismissedBuild !== info.latestBuild)
    return { kind: "soft", url: info.updateUrl, latestBuild: info.latestBuild };
  return NONE;
}

function installedBuild(): number | null {
  const n = Number.parseInt(String(Application.nativeBuildVersion ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function check(force = false) {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  if (!force && Date.now() - lastCheck < CHECK_EVERY_MS) return;
  if (checking) return checking;
  checking = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/app/version`);
      if (!res.ok) return;
      const body = await res.json();
      const info: PlatformInfo | undefined = Platform.OS === "ios" ? body?.ios : body?.android;
      const raw = await AsyncStorage.getItem(DISMISSED_KEY).catch(() => null);
      const dismissed = raw ? Number.parseInt(raw, 10) : null;
      lastCheck = Date.now();
      set(decideUpdate(installedBuild(), info, Number.isFinite(dismissed) ? dismissed : null));
    } catch {
      // No answer: say nothing. The check runs again later.
    } finally {
      checking = null;
    }
  })();
  return checking;
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  void check(true);
  AppState.addEventListener("change", (s) => {
    if (s === "active") void check();
  });
}

export function useAppUpdate(): UpdateState & { open: () => void; later: () => void } {
  const [state, setState] = useState<UpdateState>(current);
  useEffect(() => {
    watch();
    listeners.add(setState);
    setState(current);
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return {
    ...state,
    open: () => {
      if (state.url) void Linking.openURL(state.url).catch(() => {});
    },
    later: () => {
      if (state.latestBuild) void AsyncStorage.setItem(DISMISSED_KEY, String(state.latestBuild)).catch(() => {});
      set(NONE);
    },
  };
}
