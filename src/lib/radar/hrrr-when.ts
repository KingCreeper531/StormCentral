/** Which HRRR run should be on IEM, and which one still does (./hrrr has the rest). */

const HOUR = 3_600_000;

/** How long after its start a run is mostly on IEM. */
export const HRRR_LATENCY_MS = 2 * HOUR;

/** With IEM late, a run this much older than the one that should be there still does. */
export const HRRR_BACK_MS = 4 * HOUR;

/** Start of the newest HRRR run IEM should have finished processing. */
export function hrrrInit(now: number): number {
  return Math.floor((now - HRRR_LATENCY_MS) / HOUR) * HOUR;
}

/** Whether `init` is recent enough to stand in for `wanted`. */
export const standsIn = (init: number | null | undefined, wanted: number | null): init is number => init != null && wanted != null && init <= wanted && wanted - init <= HRRR_BACK_MS;
