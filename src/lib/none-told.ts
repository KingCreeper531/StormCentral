import { trueTime } from "./feeds/true-time";

/**
 * Whether an empty answer may be told as "none": it's here, it's the answer to this very question, and it isn't too old
 * (`atMost`). Not `!isLoading`: without a connection a question only waits, and never loads. Until then it's "Loading",
 * or what went wrong. What an answer does have is shown however old it is.
 */
export function tellsNone(q: { data?: unknown; dataUpdatedAt: number; isPlaceholderData?: boolean }, now: number, atMost = Infinity): boolean {
  if (q.data === undefined || q.isPlaceholderData) return false;
  // Our server may give out its last answer for a while when the source fails: some say when that was made.
  const made = Date.parse((q.data as { updated?: string } | null)?.updated ?? "");
  return now - trueTime(q.dataUpdatedAt) <= atMost && !(now - made > atMost);
}
