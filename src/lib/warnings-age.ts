import { eventNumber } from "./alerts";
import { HttpError } from "./api/http-error";
import type { WeatherAlert } from "./api/types";
import { trueTime } from "./feeds/true-time";

/**
 * How old a list of warnings already was when it got here. While the National Weather Service doesn't answer, our server
 * goes on giving out its last list for a few minutes and says how old that is (feeds/alerts.ts). Never worked out from
 * the list's time and this device's clock: that may be minutes or hours wrong.
 */
interface Asked {
  data?: { old?: number };
  /** When it got here, epoch ms; 0 for never. */
  dataUpdatedAt: number;
  /** Asking for a newer one failed. */
  error?: unknown;
  /** The last time it did. Not known: just now. */
  errorUpdatedAt?: number;
  /** "paused": there's no connection, so nobody was asked. */
  fetchStatus?: string;
}

const MIN = 60_000;
/** On a good day a list is a minute old at most, and the next one here a few seconds later. An older one is said to be. */
export const OLD_MS = 2 * MIN;
/** A list left on a screen longer than this isn't one the server gives out by now. */
const LEFT_MS = 12 * 60_000;

/** When the list was made, by this device's clock, if it's an old one standing in; else null. */
export const oldSince = ({ data, dataUpdatedAt }: Asked): number | null => (data?.old && dataUpdatedAt ? dataUpdatedAt - data.old * 1000 : null);

/**
 * The same for a list this page has kept because the weather service and our server both refuse, or because there's no
 * connection to ask over: nobody says how old it is, so the page does. Refused only counts once it was that old already:
 * after a shorter silence the next answer is on its way.
 */
const keptSince = ({ dataUpdatedAt, error, errorUpdatedAt = Infinity, fetchStatus }: Asked): number | null =>
  fetchStatus === "paused" || (error != null && errorUpdatedAt - dataUpdatedAt > OLD_MS) ? dataUpdatedAt : null;

/** Until when the list is known to be right: when it got here, or for an old one, when it was made. */
export const knownAt = (asked: Asked): number => oldSince(asked) ?? asked.dataUpdatedAt;

/** What the page has is newer for this long at most: by then whoever gives the older list has asked anew. */
const NEWER_MS = 5 * MIN;

/** A list with the warnings' texts stays this long before one from the archive, which has none, takes its place: as long as our server waits. */
const TEXTS_MS = 2 * MIN;

/**
 * The answer to show: this one, unless it's older than what the page has. The page's own list comes straight from the
 * weather service; when that refuses the next question our server is asked, and its list may be from before a warning, or
 * one standing in. Then the page keeps its own, with its age: an older list would take away a new warning and bring back
 * one that's over. `listChanged` tells which is older, and for a list standing in its age does (in half minutes, so a
 * little older is the same one).
 */
export function newest<T extends { old?: number; from?: string; listChanged?: string; alerts?: readonly unknown[] }>(answer: T, before: { data?: T; dataUpdatedAt: number } | undefined, now: number): T {
  if (!before?.data || !before.dataUpdatedAt) return answer;
  const at = knownAt(before);
  const mineChanged = Date.parse(before.data.listChanged ?? "");
  // The weather service's servers don't always agree on when. A message from after mine proves a list newer all the same.
  const mine = (before.data.alerts ?? []) as readonly WeatherAlert[];
  const sentSince = (answer.alerts as readonly WeatherAlert[] | undefined)?.some((a) => {
    const sent = Date.parse(a.sent);
    if (sent > mineChanged) return true;
    // The archive has whole minutes: one from the minute of my list may have been sent after it. Not one that's in my list.
    const number = answer.from && sent + MIN > mineChanged ? eventNumber(a) : null;
    return !!number && !mine.some((m) => eventNumber(m) === number && Date.parse(m.sent) >= sent);
  });
  const changedBefore = Date.parse(answer.listChanged ?? "") < mineChanged && !sentSince && Math.abs(now - at) < NEWER_MS;
  const standsIn = !!answer.old && at - knownAt({ data: answer, dataUpdatedAt: now }) > MIN;
  // One warning of the archive's that came since is worth more than the texts of the others.
  const lacksTexts = !!answer.from && !before.data.from && mineChanged > 0 && !sentSince && Math.abs(now - at) < TEXTS_MS;
  return changedBefore || standsIn || lacksTexts ? { ...before.data, old: Math.max(1, Math.round((now - at) / 1000)) } : answer;
}

/** Whether one of the lists on the screen is from the archive. */
export const fromArchive = (lists: readonly (Asked & { data?: { from?: string } })[], now: number): boolean => lists.some((l) => !!l.data?.from && now - trueTime(l.dataUpdatedAt) < LEFT_MS);

/**
 * The oldest of the lists on the screen, as time of day like `now`, once it's old enough to be told: a page that kept its
 * own list of a minute ago, because a newer one is only slow to come, says nothing yet. One left from an earlier look at
 * the radar isn't on it.
 */
export function oldestSince(lists: readonly Asked[], now: number): number | null {
  const since = lists.filter((l) => now - trueTime(l.dataUpdatedAt) < LEFT_MS).map((l) => oldSince(l) ?? keptSince(l)).filter((at) => at !== null).map(trueTime).filter((at) => now - at >= OLD_MS);
  return since.length ? Math.min(...since) : null;
}

/**
 * Whether somebody has said that the weather service doesn't answer: our server with an old list, or a server with an
 * error. With no word from anyone it may as well be this phone's own line, and nobody is blamed for it. (A list kept on
 * the device since the last visit is `old: 1`, lib/kept-warnings.)
 */
export const serviceSilent = (lists: readonly Asked[]): boolean => lists.some(({ error, data }) => (error ? error instanceof HttpError : (data?.old ?? 0) > 1));
