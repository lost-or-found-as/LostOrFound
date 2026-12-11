// src/lib/quickActions.ts
// T1.9DN: long press on the app icon: «Jeg har funnet noe», «Jeg har mistet noe», «Mine saker».
// Set from the app in its language; only in builds that have expo-quick-actions.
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

export function useQuickActions(t: Translate, language: string) {
  const router = useRouter();
  useEffect(() => {
    const mod = quickActionsModule();
    if (!mod) return;
    const open = (action: any) => {
      const href = action?.params?.href;
      if (typeof href === "string" && href.startsWith("/")) router.push(href as any);
    };
    try {
      void mod.setItems?.(QUICK_ACTIONS.map((a) => ({ id: a.id, title: t(a.title), icon: Platform.OS === "ios" ? a.ios : undefined, params: { href: a.href } })));
    } catch {
      // Quick actions are a nicety; the app works without them.
    }
    let sub: { remove?: () => void } | null = null;
    try {
      if (mod.initial) open(mod.initial);
      sub = mod.addListener?.(open) ?? null;
    } catch {
      sub = null;
    }
    return () => sub?.remove?.();
    // t follows language; it is left out so a new function each render does not reset the items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, language]);
}
