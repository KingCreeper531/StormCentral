/**
 * When a page asks again: in 10 seconds when it got an older copy, as the new
 * one is on its way. Not while our server can't be reached: the page still has
 * that older copy then, and would ask every 10 seconds until it's back.
 */
export function pollAgain(interval: number | undefined, last: { status: string; data?: { refreshing?: true } }): number | false {
  return interval && last.status !== "error" && last.data?.refreshing ? 10_000 : (interval ?? false);
}
