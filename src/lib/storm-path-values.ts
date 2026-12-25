/** Which warnings have a path on the map, and how far it goes. By themselves: the opening goes by them on every page with weather. */

/** Warnings whose motion line gives a storm to follow. */
export const PATH_EVENTS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Extreme Wind Warning", "Snow Squall Warning"]);
/** How far ahead the path goes. */
export const PATH_MINUTES = 60;
/** Slower than this, a storm has no meaningful path. */
export const MIN_PATH_KT = 3;
