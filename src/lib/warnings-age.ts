/**
 * How old a list of warnings already was when it got here. While the National Weather Service doesn't answer, our server
 * goes on giving out its last list for a few minutes (feeds/alerts.ts), and the list says when it was made.
 */
interface Asked {
  data?: { updated: string };
  /** When it got here, epoch ms; 0 for never. */
  dataUpdatedAt: number;
}

const MIN = 60_000;
/**
 * On a good day a list is up to three minutes old when it arrives: a minute each on our server, at Cloudflare and in the
 * browser. Older than that, the weather service didn't answer in between.
 */
const OLD_MS = 3 * MIN;
/** Our server gives out none this old. More than that is this device's clock being wrong, not the list. */
const CLOCK_MS = 12 * MIN;

/** When the list was made if it's an old one standing in, else null. */
export function oldSince({ data, dataUpdatedAt }: Asked): number | null {
  const made = data && dataUpdatedAt ? Date.parse(data.updated) : NaN;
  const age = dataUpdatedAt - made;
  return age > OLD_MS && age < CLOCK_MS ? made : null;
}

/** Until when the list is known to be right: when it got here, or for an old one, when it was made. */
export const knownAt = (asked: Asked): number => oldSince(asked) ?? asked.dataUpdatedAt;

/** The oldest of the lists on the screen. One left from an earlier look at the radar isn't on it. */
export function oldestSince(lists: readonly Asked[], now: number): number | null {
  const since = lists.filter((l) => now - l.dataUpdatedAt < CLOCK_MS).map(oldSince).filter((at) => at !== null);
  return since.length ? Math.min(...since) : null;
}
