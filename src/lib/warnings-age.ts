/**
 * How old a list of warnings already was when it got here. While the National Weather Service doesn't answer, our server
 * goes on giving out its last list for a few minutes and says how old that is (feeds/alerts.ts). Never worked out from
 * the list's time and this device's clock: that may be minutes or hours wrong.
 */
interface Asked {
  data?: { old?: number };
  /** When it got here, epoch ms; 0 for never. */
  dataUpdatedAt: number;
}

/** A list left on a screen longer than this isn't one the server gives out by now. */
const LEFT_MS = 12 * 60_000;

/** When the list was made, by this device's clock, if it's an old one standing in; else null. */
export const oldSince = ({ data, dataUpdatedAt }: Asked): number | null => (data?.old && dataUpdatedAt ? dataUpdatedAt - data.old * 1000 : null);

/** Until when the list is known to be right: when it got here, or for an old one, when it was made. */
export const knownAt = (asked: Asked): number => oldSince(asked) ?? asked.dataUpdatedAt;

/** The oldest of the lists on the screen. One left from an earlier look at the radar isn't on it. */
export function oldestSince(lists: readonly Asked[], now: number): number | null {
  const since = lists.filter((l) => now - l.dataUpdatedAt < LEFT_MS).map(oldSince).filter((at) => at !== null);
  return since.length ? Math.min(...since) : null;
}
