// src/lib/nearbyFilters.ts
// T1.9CD: filters for «Varsler i nærheten»: category, only new, period and distance. The list is
// newest first (the server sends it that way). Distance uses the case's rounded point (about 1 km)
// and the phone's last known position, so it is shown as «ca. X km».
import { LANGUAGES } from "../i18n/languages";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type NearbyPeriod = "ALL" | "TODAY" | "7" | "30";
export type NearbyDistance = 0 | 1000 | 2000 | 5000; // 0 = any distance
export type NearbyFilters = { category: string | null; onlyNew: boolean; period: NearbyPeriod; distance: NearbyDistance };
export type Point = { latitude: number; longitude: number };

export const DEFAULT_NEARBY_FILTERS: NearbyFilters = { category: null, onlyNew: false, period: "ALL", distance: 0 };
export const PERIODS: NearbyPeriod[] = ["ALL", "TODAY", "7", "30"];
export const DISTANCES: NearbyDistance[] = [0, 1000, 2000, 5000];
const KEY = "lof.nearbyFilters.v1";

export function distanceMeters(a: Point | null | undefined, b: Point | null | undefined): number | null {
  if (!a || !b) return null;
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Kilometres with one decimal under 10 km, whole kilometres above (comma in Norwegian). */
export function kmText(meters: number, language: string): string {
  const km = meters / 1000;
  const n = km < 10 ? Math.max(0.1, Math.round(km * 10) / 10) : Math.round(km);
  return n.toLocaleString(LANGUAGES.find((l) => l.code === language)?.locale, { maximumFractionDigits: 1 });
}

type Item = { created_at?: string | null; read_at?: string | null; report_context?: { category?: string | null; point?: Point | null } | null };

export function startOfPeriod(period: NearbyPeriod, now = new Date()): number | null {
  if (period === "ALL") return null;
  if (period === "TODAY") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  return now.getTime() - Number(period) * 24 * 60 * 60 * 1000;
}

export function filterNearby<T extends Item>(items: T[], f: NearbyFilters, me: Point | null, now = new Date()): T[] {
  const since = startOfPeriod(f.period, now);
  return items.filter((item) => {
    if (f.category && String(item.report_context?.category || "").toUpperCase() !== f.category) return false;
    if (f.onlyNew && item.read_at) return false;
    if (since != null && Date.parse(String(item.created_at || "")) < since) return false;
    if (f.distance) {
      const d = distanceMeters(me, item.report_context?.point || null);
      // Without a position (or a case point) the distance filter cannot judge; keep the case.
      if (d != null && d > f.distance) return false;
    }
    return true;
  });
}

/** Categories that are in the list, most cases first, so a chip never leads to an empty list. */
export function presentCategories(items: Item[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const c = String(item.report_context?.category || "").toUpperCase();
    if (c) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export async function readNearbyFilters(): Promise<NearbyFilters> {
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(KEY)) || "null");
    return {
      category: typeof raw?.category === "string" ? raw.category : null,
      onlyNew: raw?.onlyNew === true,
      period: PERIODS.includes(raw?.period) ? raw.period : "ALL",
      distance: DISTANCES.includes(raw?.distance) ? raw.distance : 0,
    };
  } catch {
    return DEFAULT_NEARBY_FILTERS;
  }
}

export function saveNearbyFilters(f: NearbyFilters): void {
  void AsyncStorage.setItem(KEY, JSON.stringify(f)).catch(() => {});
}
