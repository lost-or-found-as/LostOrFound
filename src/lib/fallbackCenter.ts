// src/lib/fallbackCenter.ts
// T1.9DB: where a map starts when the phone has not shared its position: the capital of the
// country the phone is set to (København for Denmark, Stockholm for Sweden …), Oslo otherwise.
import * as Localization from "expo-localization";

export type Point = { latitude: number; longitude: number };

const OSLO: Point = { latitude: 59.9139, longitude: 10.7522 };

const CAPITALS: Record<string, Point> = {
  NO: OSLO,
  SE: { latitude: 59.3293, longitude: 18.0686 },
  DK: { latitude: 55.6761, longitude: 12.5683 },
  FI: { latitude: 60.1699, longitude: 24.9384 },
  IS: { latitude: 64.1466, longitude: -21.9426 },
  DE: { latitude: 52.52, longitude: 13.405 },
  NL: { latitude: 52.3676, longitude: 4.9041 },
  BE: { latitude: 50.8503, longitude: 4.3517 },
  FR: { latitude: 48.8566, longitude: 2.3522 },
  ES: { latitude: 40.4168, longitude: -3.7038 },
  PT: { latitude: 38.7223, longitude: -9.1393 },
  IT: { latitude: 41.9028, longitude: 12.4964 },
  AT: { latitude: 48.2082, longitude: 16.3738 },
  CH: { latitude: 46.948, longitude: 7.4474 },
  PL: { latitude: 52.2297, longitude: 21.0122 },
  IE: { latitude: 53.3498, longitude: -6.2603 },
  GB: { latitude: 51.5074, longitude: -0.1278 },
  EE: { latitude: 59.437, longitude: 24.7536 },
  LV: { latitude: 56.9496, longitude: 24.1052 },
  LT: { latitude: 54.6872, longitude: 25.2797 },
  US: { latitude: 40.7128, longitude: -74.006 },
  CA: { latitude: 43.6532, longitude: -79.3832 },
  AU: { latitude: -33.8688, longitude: 151.2093 },
};

/** The capital for a two-letter region code; Oslo when the code is unknown. */
export function centerForRegion(region?: string | null): Point {
  return CAPITALS[String(region || "").toUpperCase()] ?? OSLO;
}

/** The start point for maps on this phone, from its region setting. */
export function fallbackCenter(): Point {
  try {
    return centerForRegion(Localization.getLocales()[0]?.regionCode);
  } catch {
    return OSLO;
  }
}
