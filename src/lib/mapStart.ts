// src/lib/mapStart.ts
/** T1.9FW: a start point passed as route params, or null when missing or not a real coordinate. */
export function parseStart(lat?: string, lng?: string): { latitude: number; longitude: number } | null {
  const latitude = Number(lat), longitude = Number(lng);
  if (lat == null || lng == null || lat === "" || lng === "") return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}
