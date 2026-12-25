// On their own: every page reads the settings and Radar draws the markers, and few need the rest of lib/chasers.
/** How long sharing lasts before it turns itself off, in hours. */
export const SHARE_HOURS = [1, 4, 12] as const;
export type ShareHours = (typeof SHARE_HOURS)[number];
export const DEFAULT_SHARE_HOURS: ShareHours = 4;
/** After this a marker looks stale. */
export const CHASER_STALE_MS = 5 * 60_000;
