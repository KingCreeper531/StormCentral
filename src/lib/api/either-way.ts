import { inTime, soon } from "../in-time";
import { HttpError } from "./http-error";

/** Warnings wait this long for the code. The rest can be the whole warning map, which a slow line had better not load for nothing. */
const URGENT_MS = 3_000;
const CALM_MS = 10_000;
/** When our server doesn't answer either, the code gets this much longer. */
const LAST_MS = 5_000;

/**
 * A question the browser answers itself with code that `load` brings (`ask`), or our server (`server`). When the code is
 * late, or its file fails (gone after an update, a dead spot), our server is asked as well: whichever answers first
 * counts, and when one of the two can't, the other does. What's older than what the page has, the page leaves
 * (lib/warnings-age: `newest`).
 */
export function eitherWayWith<C>(load: () => Promise<C>) {
  const [inUrgent, inCalm] = [inTime(load, URGENT_MS), inTime(load, CALM_MS)];
  return async function eitherWay<T>(urgent: boolean, ask: (code: C) => Promise<T>, server: () => Promise<T>): Promise<T> {
    const code = await (urgent ? inUrgent : inCalm)();
    if (code) return ask(code);
    let done = false;
    // A file that failed is asked for again here.
    const file = load();
    const asked = server();
    const own = file.then((c) => (done ? asked : ask(c)));
    const ours = asked.catch(async (err: unknown) => {
      // "Not a question I can answer" stays the answer.
      if ((err instanceof HttpError && err.status === 400) || !(await soon(file, LAST_MS))) throw err;
      return own.catch(() => {
        throw err;
      });
    });
    return Promise.race([ours, own.catch(() => ours)]).finally(() => (done = true));
  };
}
