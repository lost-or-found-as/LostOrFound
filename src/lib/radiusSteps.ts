// src/lib/radiusSteps.ts
// T1.9FC: free radius with quick picks and − / +. The step is finer for small sizes.
// T1.9FD: one scale per use. A place (circle) goes from 100 m to 10 km; a route's width on each
// side from 25 m to 2 km, since 500 m each side was already far too wide along a road or path;
// «Varsle meg der jeg er» from 500 m (was 1 km).

export type RadiusScale = {
  min: number;
  max: number;
  quick: readonly number[];
  /** [below this size, use this step], in order; the last step is used above them all. */
  grid: readonly (readonly [number, number])[];
  last: number;
};

export const CIRCLE_SCALE: RadiusScale = {
  min: 100,
  max: 10_000,
  quick: [500, 1000, 3000],
  grid: [[1000, 100], [3000, 250], [5000, 500]],
  last: 1000,
};

export const ROUTE_SCALE: RadiusScale = {
  min: 25,
  max: 2000,
  quick: [50, 100, 250],
  grid: [[100, 25], [500, 50], [1000, 100]],
  last: 250,
};

export const CURRENT_LOCATION_SCALE: RadiusScale = { ...CIRCLE_SCALE, min: 500 };

/** Width each side for a new route. */
export const ROUTE_START_WIDTH = 100;

export const RADIUS_MIN_M = CIRCLE_SCALE.min;
export const RADIUS_MAX_M = CIRCLE_SCALE.max;
export const RADIUS_QUICK_M = CIRCLE_SCALE.quick;

function stepFor(meters: number, scale: RadiusScale): number {
  for (const [below, step] of scale.grid) if (meters < below) return step;
  return scale.last;
}

export function clampRadius(meters: number, min = RADIUS_MIN_M, max = RADIUS_MAX_M): number {
  const n = Math.round(Number(meters));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** The next size up (+) or down (−) on the step grid. An odd value from before snaps to the grid. */
export function stepRadius(meters: number, direction: 1 | -1, scale: RadiusScale = CIRCLE_SCALE): number {
  const current = clampRadius(meters, scale.min, scale.max);
  if (direction > 0) {
    const step = stepFor(current, scale);
    return clampRadius(Math.floor(current / step) * step + step, scale.min, scale.max);
  }
  const step = stepFor(current - 1, scale);
  return clampRadius(Math.ceil(current / step) * step - step, scale.min, scale.max);
}
