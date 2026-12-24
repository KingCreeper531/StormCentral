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

/**
 * The answer to show: this one, unless it's a list standing in that is older than what the page has (its own from the
 * weather service, say, before that stopped answering). Then the page keeps that, with its age: an older list would
 * bring back warnings that are over and lose new ones. `old` counts in half minutes, so a little older is the same one.
 */
export function newest<T extends { old?: number }>(answer: T, before: { data?: T; dataUpdatedAt: number } | undefined, now: number): T {
  if (!answer.old || !before?.data || !before.dataUpdatedAt) return answer;
  const at = knownAt(before);
  return at - knownAt({ data: answer, dataUpdatedAt: now }) > 60_000 ? { ...before.data, old: Math.round((now - at) / 1000) } : answer;
}

/** The oldest of the lists on the screen. One left from an earlier look at the radar isn't on it. */
export function oldestSince(lists: readonly Asked[], now: number): number | null {
  const since = lists.filter((l) => now - l.dataUpdatedAt < LEFT_MS).map(oldSince).filter((at) => at !== null);
  return since.length ? Math.min(...since) : null;
}
