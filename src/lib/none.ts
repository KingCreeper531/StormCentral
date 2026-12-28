

const MIN = 60_000;
/** How old an answer may be and still say that there's nothing: past that something may have come since. Always longer than the page waits before it asks again. */
export const NONE_MS = { cells: 10 * MIN, reports: 15 * MIN, gauges: 2 * 60 * MIN, rain: 2 * 60 * MIN, outlook: 3 * 60 * MIN, cyclones: 6 * 60 * MIN, fires: 6 * 60 * MIN };

export type Search = { data?: readonly unknown[]; isError: boolean; isPending: boolean; fetchStatus: string };
