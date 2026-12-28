const DATE_TOKEN = /\{date(?:-([1-7]))?\}/g;

/**
 * Fills date tokens for daily imagery (NASA GIBS and similar): {date} is
 * yesterday in UTC, {date-2} two days ago, up to {date-7}.
 */
export function expandTileUrl(url: string, nowMs: number): string {
  return url.replace(DATE_TOKEN, (_, back: string | undefined) => new Date(nowMs - Number(back ?? 1) * 86_400_000).toISOString().slice(0, 10));
}
