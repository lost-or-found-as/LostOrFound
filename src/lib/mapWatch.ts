// src/lib/mapWatch.ts
// T1.9EZ: a tester's Honor phone shows every Google map white (no streets) while the key answers
// 200. To see what the map itself does there, a map that is ready but has not drawn its tiles
// within 15 seconds is reported to Sentry (Android only, once per screen and app start). Sentry
// adds the phone model and Android version.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { reportHandledError } from "./sentry";

const LOAD_TIMEOUT_MS = 15000;
const reported = new Set<string>();

export function useMapLoadWatch(screen: string) {
  const ready = useRef(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const timer = setTimeout(() => {
      if (loaded.current || reported.has(screen)) return;
      reported.add(screen);
      reportHandledError(new Error(`MAP_NOT_LOADED ${screen} ready=${ready.current}`), "map.load", "MAP_NOT_LOADED");
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [screen]);
  return {
    onMapReady: () => {
      ready.current = true;
    },
    onMapLoaded: () => {
      loaded.current = true;
    },
  };
}
