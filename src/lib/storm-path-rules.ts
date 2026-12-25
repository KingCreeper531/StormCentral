/** Which warnings have a path, and how far it goes: what every page asks. The path itself (storm-path.ts) comes with a map. */

/** Warnings whose motion line gives a storm to follow. */
export const PATH_EVENTS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Extreme Wind Warning", "Snow Squall Warning"]);
/** How far ahead the path goes. */
export const PATH_MINUTES = 60;
/** Slower than this, a storm has no meaningful path. */
export const MIN_PATH_KT = 3;
