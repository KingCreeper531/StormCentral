/** How long a chaser's sharing lasts before it turns itself off, in hours. By itself: the saved settings need it on every page, and the rest of lib/chasers nowhere but around chasers. */
export const SHARE_HOURS = [1, 4, 12] as const;
export type ShareHours = (typeof SHARE_HOURS)[number];
export const DEFAULT_SHARE_HOURS: ShareHours = 4;
