// src/lib/reviewPrompt.ts
// T1.9DN: ask for a store rating once, at a happy moment: the owner opens a lost case that is
// solved. The phone shows its own rating box (we cannot style it, and Apple and Google decide
// whether it appears; iPhone at most three times a year). Never twice from this install.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { storeReviewModule } from "./nativeExtras";

export const REVIEW_KEY = "lof.review.requested.v1";
export const REVIEW_DELAY_MS = 2500;

export async function maybeAskForReview(): Promise<boolean> {
  try {
    const mod = storeReviewModule();
    if (!mod) return false;
    if (await AsyncStorage.getItem(REVIEW_KEY)) return false;
    if (!(await mod.isAvailableAsync?.())) return false;
    if (mod.hasAction && !(await mod.hasAction())) return false;
    await AsyncStorage.setItem(REVIEW_KEY, new Date().toISOString());
    await mod.requestReview();
    return true;
  } catch {
    return false;
  }
}
