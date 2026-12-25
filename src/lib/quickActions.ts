// src/lib/quickActions.ts
// T1.9DN: long press on the app icon: «Jeg har funnet noe», «Jeg har mistet noe», «Mine saker».
// Set from the app in its language; only in builds that have expo-quick-actions.
// T1.9DS fix: the items are set in the root layout, but the jump happens from the tab layout,
// after navigation is ready and one tick later (as the package's own router helper does). Before,
// router.push ran in the root layout before navigation was ready, and the app stayed on Forside.
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { router, usePathname } from "expo-router";
import { launchActionModule, quickActionsModule } from "./nativeExtras";

type Translate = (key: any) => string;

export const QUICK_ACTIONS = [
  { id: "found", title: "quickActions.found", href: "/(report)/register?type=FOUND", ios: "symbol:hand.raised" },
  // T1.9GA: straight to the camera for a found item (iOS shows up to four items).
  { id: "foundCamera", title: "quickActions.foundCamera", href: "/(report)/register?type=FOUND&camera=1", ios: "symbol:camera" },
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

/** The screen a quick action asked for, until the app is actually there. */
let pendingHref: string | null = null;
let currentPath = "";
const pathOf = (href: string) => href.split("?")[0].replace(/\/\([^)]+\)/g, "") || "/";

/**
 * Tab layout: open the screen the user picked, at cold start and while the app runs.
 * T1.9EA fix: on a warm start the jump could be overtaken (the app coming back to the front, or
 * the layout mounting again), so the app stayed on Forside. The wanted screen is now kept until
 * the app is there, and the jump is tried again a few times and when the app comes to the front.
 */
/**
 * T1.9FZ: the action that started the app is read before the first frame, so Forside is never
 * shown on the way (tester 25.12). Returns true while the jump is pending; the tab layout then
 * covers Forside with the plain background, which the form screen also has.
 */
function primeStartAction() {
  if (initialHandled) return;
  try {
    const mod = quickActionsModule();
    if (!mod) return;
    let href = hrefOf(mod.initial);
    if (!href) href = hrefOf(launchActionModule()?.takePending?.());
    if (href) {
      initialHandled = true;
      pendingHref = href;
    }
  } catch {
    // Quick actions are a nicety; the app works without them.
  }
}

export function useQuickActionNavigation(): boolean {
  useState(() => {
    primeStartAction();
    return 0;
  });
  const [timedOut, setTimedOut] = useState(false);
  const pathname = usePathname();
  currentPath = pathname || "";
  if (pendingHref && pathOf(pendingHref) === currentPath) pendingHref = null;
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), 3000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const mod = quickActionsModule();
    if (!mod) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tryJump = () => {
      if (!pendingHref) return;
      if (pathOf(pendingHref) === currentPath) {
        pendingHref = null;
        return;
      }
      try {
        router.navigate(pendingHref as any);
      } catch {
        // Navigation not ready yet; the next try handles it.
      }
    };
    const open = (action: any) => {
      const href = hrefOf(action);
      if (!href) return;
      pendingHref = href;
      for (const ms of [0, 400, 1200, 2500]) timers.push(setTimeout(tryJump, ms));
    };
    // T1.9EC: on iOS the action that starts the app never reaches expo-quick-actions (scene life
    // cycle); our own module keeps it. Taken when the layout mounts and when the app comes to the front.
    const takeKept = () => {
      try {
        const kept = launchActionModule()?.takePending?.();
        if (kept) open(kept);
      } catch {
        // Older builds have no such module.
      }
    };
    let sub: { remove?: () => void } | null = null;
    try {
      if (mod.initial && !initialHandled) {
        initialHandled = true;
        open(mod.initial);
      }
      sub = mod.addListener?.((action: any) => {
        launchActionModule()?.takePending?.();
        open(action);
      }) ?? null;
    } catch {
      sub = null;
    }
    const appState = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      for (const ms of [0, 400]) timers.push(setTimeout(takeKept, ms));
      if (pendingHref) for (const ms of [0, 400]) timers.push(setTimeout(tryJump, ms));
    });
    takeKept();
    // A jump that was cut short by the layout mounting again, or read before the first frame
    // (T1.9FZ), is finished here.
    if (pendingHref) for (const ms of [0, 400, 1200, 2500]) timers.push(setTimeout(tryJump, ms));
    return () => {
      sub?.remove?.();
      appState.remove();
      timers.forEach(clearTimeout);
    };
  }, []);
  return !!pendingHref && !timedOut;
}

/** Kept for older call sites. */
export function useQuickActions(t: Translate, language: string) {
  useQuickActionItems(t, language);
}
