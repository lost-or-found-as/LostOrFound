// src/lib/nativeExtras.ts
// T1.9DN: native features that arrive with the next app build: the store review prompt
// (expo-store-review), file sharing on Android (expo-sharing) and home screen quick actions
// (expo-quick-actions). OTA updates reach every 1.0.0 build, also builds without these modules,
// so each one is used only after checking that its native part is in this build.
import { requireOptionalNativeModule } from "expo";

function hasNative(name: string): boolean {
  try {
    return !!requireOptionalNativeModule(name);
  } catch {
    return false;
  }
}

function load(nativeName: string, pkg: () => any): any | null {
  if (!hasNative(nativeName)) return null;
  try {
    return pkg();
  } catch {
    return null;
  }
}

export const NATIVE_NAMES = { storeReview: "ExpoStoreReview", sharing: "ExpoSharing", quickActions: "ExpoQuickActions" } as const;

export const storeReviewModule = () => load(NATIVE_NAMES.storeReview, () => require("expo-store-review"));
export const sharingModule = () => load(NATIVE_NAMES.sharing, () => require("expo-sharing"));
export const quickActionsModule = () => load(NATIVE_NAMES.quickActions, () => require("expo-quick-actions"));
