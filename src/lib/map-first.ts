/**
 * On a slow line the map of all warnings and advisories, a megabyte, waits for the code of the radar's map, as it did
 * when that was a part of the page's own: with both on the line at once the map came last, and the rain stood still
 * until then. The place's own warnings and the country's storm warnings come another way, and never wait.
 */
let turn: Promise<unknown> = Promise.resolve();
/** They wait this long at most. */
const MOST_MS = 8_000;

/** `code` settles once the map's code is here, or can't be had. */
export function mapFirst(code: Promise<unknown>) {
  turn = Promise.race([code.catch(() => {}), new Promise((r) => setTimeout(r, MOST_MS))]);
}
export const afterMap = () => turn;
