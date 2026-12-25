import { trueTime } from "./feeds/true-time";

const MIN = 60_000;
/** How old an answer may be and still say that there's nothing: past that something may have come since. Always longer than the page waits before it asks again. */
export const NONE_MS = { cells: 10 * MIN, reports: 15 * MIN, gauges: 2 * 60 * MIN, rain: 2 * 60 * MIN, outlook: 3 * 60 * MIN, cyclones: 6 * 60 * MIN, fires: 6 * 60 * MIN };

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

/**
 * Why there's no answer, once a question has failed: also while it's asked again, when its error is gone for the moment.
 * With "Loading" in between nobody would learn that the source refuses.
 */
export const whyNone = (q: { data?: unknown; error: unknown; errorUpdateCount: number; failureCount: number; failureReason?: unknown }): unknown =>
  q.error ?? (q.data === undefined && (q.errorUpdateCount > 0 || q.failureCount > 1) ? (q.failureReason ?? new Error("no answer")) : null);

type Search = { data?: readonly unknown[]; isError: boolean; isPending: boolean; fetchStatus: string };
/** What a search box may say of the places it asked for: "none" only when everybody who was asked has answered. */
export function searchState(asked: readonly Search[]): "waits" | "found" | "failed" | "none" {
  if (asked.some((q) => q.isPending && q.fetchStatus !== "idle")) return "waits";
  if (asked.some((q) => q.data?.length)) return "found";
  return asked.some((q) => q.isError) ? "failed" : "none";
}
