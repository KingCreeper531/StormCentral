// A file of its own: every page needs these, and only maps the sums in lib/storm-path.
/** Warnings whose motion line gives a storm to follow. */
export const PATH_EVENTS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Extreme Wind Warning", "Snow Squall Warning"]);

/** How far ahead the path goes. */
export const PATH_MINUTES = 60;

/** Slower than this, a storm has no meaningful path. */
export const MIN_PATH_KT = 3;
