// src/lib/quickActions.ts
// T1.9DN: long press on the app icon: «Jeg har funnet noe», «Jeg har mistet noe», «Mine saker».
// Set from the app in its language; only in builds that have expo-quick-actions.
// T1.9DS fix: the items are set in the root layout, but the jump happens from the tab layout,
// after navigation is ready and one tick later (as the package's own router helper does). Before,
// router.push ran in the root layout before navigation was ready, and the app stayed on Forside.
import { useEffect } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { quickActionsModule } from "./nativeExtras";

type Translate = (key: any) => string;

export const QUICK_ACTIONS = [
  { id: "found", title: "quickActions.found", href: "/(report)/register?type=FOUND", ios: "symbol:hand.raised" },
  { id: "lost", title: "quickActions.lost", href: "/(report)/register?type=LOST", ios: "symbol:magnifyingglass" },
  { id: "mine", title: "quickActions.mine", href: "/my-reports", ios: "symbol:list.bullet" },
] as const;

/** Root layout: the three items, in the app's language. */
export function useQuickActionItems(t: Translate, language: string) {
  useEffect(() => {
    const mod = quickActionsModule();
    if (!mod) return;
    try {
      void mod.setItems?.(QUICK_ACTIONS.map((a) => ({ id: a.id, title: t(a.title), icon: Platform.OS === "ios" ? a.ios : undefined, params: { href: a.href } })));
    } catch {
      // Quick actions are a nicety; the app works without them.
    }
    // t follows language; it is left out so a new function each render does not reset the items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);
}

/** The action that started the app is handled once, even if the tab layout mounts again. */
let initialHandled = false;

export function hrefOf(action: any): string | null {
  const href = action?.params?.href;
  return typeof href === "string" && href.startsWith("/") ? href : null;
}

/** Tab layout: open the screen the user picked, at cold start and while the app runs. */
export function useQuickActionNavigation() {
  const router = useRouter();
  useEffect(() => {
    const mod = quickActionsModule();
    if (!mod) return;
    let live = true;
    const open = (action: any) => {
      const href = hrefOf(action);
      if (!live || !href) return;
      setTimeout(() => router.navigate(href as any), 0);
    };
    let sub: { remove?: () => void } | null = null;
    try {
      if (mod.initial && !initialHandled) {
        initialHandled = true;
        open(mod.initial);
      }
      sub = mod.addListener?.(open) ?? null;
    } catch {
      sub = null;
    }
    return () => {
      live = false;
      sub?.remove?.();
    };
  }, [router]);
}

/** Kept for older call sites. */
export function useQuickActions(t: Translate, language: string) {
  useQuickActionItems(t, language);
}
