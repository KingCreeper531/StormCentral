/**
 * Radar history. The national composite (IEM: N0R from 1995, N0Q since about
 * 2010) and Level II volumes (NOAA's archive on AWS) go back to 1995, and so
 * do IEM's warnings (county-based before October 2007, when warnings got
 * polygons). Its storm reports start in the mid-2000s, and the Level III
 * bucket in April 2020 (the super-res N0B and N0G in February 2022).
 */

export const ARCHIVE_START = Date.UTC(1995, 0, 1);
export const L3_ARCHIVE_START = Date.UTC(2020, 3, 1);

/** A moment to look back at, as epoch ms, or null when it's out of the archive's range (or not a time). */
export function archiveTime(value: string | number | null | undefined, now = Date.now()): number | null {
  if (value == null || value === "") return null;
  const t = typeof value === "number" ? value : /^\d+$/.test(value) ? Number(value) : Date.parse(value);
  return Number.isFinite(t) && t >= ARCHIVE_START && t <= now ? Math.floor(t / 60_000) * 60_000 : null;
}

/**
 * Seconds a response may be cached: a day once the time asked for (`value`)
 * has settled (`settledMs` in the past: late reports have come in), `live` for
 * the present.
 */
export function archiveMaxAge(value: string | null, live: number, settledMs = 3_600_000, now = Date.now()): number {
  const t = archiveTime(value, now);
  return t != null && now - t > settledMs ? 86_400 : live;
}

/** `2013-05-20T20:00Z`: the minute, as the upstream archives take it. */
export const isoMinute = (t: number) => new Date(t).toISOString().slice(0, 16) + "Z";
