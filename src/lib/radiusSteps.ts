// src/lib/radiusSteps.ts
// T1.9FC: free radius from 100 m to 10 km, with quick picks and − / +. The step is finer for small
// areas: 100 m up to 1 km, 250 m up to 3 km, 500 m up to 5 km, then 1 km. A town needs small
// areas; mountains and forest can go large.

export const RADIUS_MIN_M = 100;
export const RADIUS_MAX_M = 10_000;
export const RADIUS_QUICK_M = [500, 1000, 3000] as const;

function stepFor(meters: number): number {
  if (meters < 1000) return 100;
  if (meters < 3000) return 250;
  if (meters < 5000) return 500;
  return 1000;
}

export function clampRadius(meters: number, min = RADIUS_MIN_M, max = RADIUS_MAX_M): number {
  const n = Math.round(Number(meters));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** The next size up (+) or down (−) on the step grid. An odd value from before snaps to the grid. */
export function stepRadius(meters: number, direction: 1 | -1, min = RADIUS_MIN_M, max = RADIUS_MAX_M): number {
  const current = clampRadius(meters, min, max);
  if (direction > 0) {
    const step = stepFor(current);
    return clampRadius(Math.floor(current / step) * step + step, min, max);
  }
  const step = stepFor(current - 1);
  return clampRadius(Math.ceil(current / step) * step - step, min, max);
}
