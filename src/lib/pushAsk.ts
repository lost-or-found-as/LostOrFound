// src/lib/pushAsk.ts
// T1.9CG: the app asks to turn on notices right after a case is registered, when the user sees
// why they matter. iPhone shows its own permission box only once, so we ask in our own words
// first, at most twice (this case and the next), and never when push is already on or blocked.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getPushPermissionState, registerPushInstallation } from "./pushNotifications";
import type { Lang } from "../i18n/languages";

const KEY = "lof.pushAsk.v1";
export const MAX_ASKS = 2;

type Store = { asked: number; at: string | null };

async function readStore(): Promise<Store> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : null;
    return { asked: Number(v?.asked) || 0, at: typeof v?.at === "string" ? v.at : null };
  } catch {
    return { asked: 0, at: null };
  }
}

/** Pure: whether to show the question. */
export function shouldAsk(permission: "granted" | "denied" | "undetermined", asked: number): boolean {
  return permission === "undetermined" && asked < MAX_ASKS;
}

/**
 * "ask": show our sheet. "none": nothing to do. When the phone already allows notices but this
 * account is not registered, it is registered quietly (no question needed).
 */
export async function pushAskDecision(language: Lang): Promise<"ask" | "none"> {
  try {
    const permission = await getPushPermissionState();
    if (permission === "granted") {
      await registerPushInstallation(language).catch(() => {});
      return "none";
    }
    const store = await readStore();
    return shouldAsk(permission, store.asked) ? "ask" : "none";
  } catch {
    return "none";
  }
}

export async function markAsked(): Promise<void> {
  try {
    const store = await readStore();
    await AsyncStorage.setItem(KEY, JSON.stringify({ asked: store.asked + 1, at: new Date().toISOString() }));
  } catch {
    // Storage full or unavailable: asking again later is harmless.
  }
}
