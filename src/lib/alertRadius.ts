// src/lib/alertRadius.ts
// T1.9DT: area-alert sizes: 1, 2, 3, 5 km, or ½, 1, 2, 3 miles on phones that use miles.
// T1.9DW: where an alert starts. Things stay where they were lost: the case's own area, at least
// the smallest choice. Animals move: a cat stays near home (1 km / ½ mile), other animals 2 km /
// 1 mile, a dog 3 km / 2 miles. The owner can always pick another size before buying.
export const ALERT_CIRCLE_METRIC = [1000, 2000, 3000, 5000];
export const ALERT_CIRCLE_IMPERIAL = [805, 1609, 3219, 4828];
export const ALERT_ROUTE_METRIC = [250, 500, 1000, 2000];
export const ALERT_ROUTE_IMPERIAL = [402, 805, 1609];

const ANIMAL_KEYS = new Set(["DOG", "CAT", "BIRD", "RABBIT", "SMALL_PET", "REPTILE", "HORSE", "OTHER_PET", "CUSTOM"]);

export const alertCircleOptions = (imperial: boolean) => (imperial ? ALERT_CIRCLE_IMPERIAL : ALERT_CIRCLE_METRIC);
export const alertRouteOptions = (imperial: boolean) => (imperial ? ALERT_ROUTE_IMPERIAL : ALERT_ROUTE_METRIC);

export type AlertSubject = { category?: string | null; subcategoryKey?: string | null };

/** The smallest circle an alert for this case starts with. */
export function alertStartRadius(subject: AlertSubject | null | undefined, imperial: boolean): number {
  const opts = alertCircleOptions(imperial);
  const key = String(subject?.subcategoryKey || "").toUpperCase();
  const animal = String(subject?.category || "").toUpperCase() === "PETS" && ANIMAL_KEYS.has(key);
  if (!animal) return opts[0];
  if (key === "DOG") return opts[2];
  if (key === "CAT") return opts[0];
  return opts[1];
}

/** The nearest choice that is at least `radius` (the largest when none is). */
export function snapUp(radius: number, options: number[]): number {
  const r = Number(radius) || 0;
  return options.find((o) => o >= r - 0.5) ?? options[options.length - 1];
}
