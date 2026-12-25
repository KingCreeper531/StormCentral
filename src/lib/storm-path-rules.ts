/** Which warnings have a path, and how far it goes: what every page asks. The path itself (storm-path.ts) comes with a map. */

/** Warnings whose motion line gives a storm to follow. */
export const PATH_EVENTS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Extreme Wind Warning", "Snow Squall Warning"]);
/** How far ahead the path goes. */
export const PATH_MINUTES = 60;
/** Slower than this, a storm has no meaningful path. */
export const MIN_PATH_KT = 3;
/** With a motion line older than this no clock time is told: 9 of 10 storms came up to 20 minutes before it, by newer lines up to 14 (counted: storm-path.ts). */
const TIMED_MIN = 15;
/** Whether the warning's motion line is new enough for clock times. */
export const pathTimed = (m: { time: string }, now: number) => now - Date.parse(m.time) <= TIMED_MIN * 60_000;
