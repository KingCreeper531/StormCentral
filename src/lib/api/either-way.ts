import { inTime, soon } from "../in-time";
import { held } from "../until-there";
import { HttpError } from "./http-error";

/** Warnings wait this long for the code. The rest can be the whole warning map, which a slow line had better not load for nothing. */
const URGENT_MS = 3_000;
const CALM_MS = 10_000;
/** When our server doesn't answer either, the code gets this much longer. */
const LAST_MS = 5_000;

/**
 * A question the browser answers itself with code that `load` brings (`ask`), or our server (`server`). When the code is
 * late, or its file fails (gone after an update, a dead spot), our server is asked, and the code still helps out when
 * that can't answer. Of an urgent question both go on side by side, and whichever answers first counts.
 */
export function eitherWayWith<C>(load: () => Promise<C>) {
  // The warnings for the place ask for the file with every question; the map asks many, and waits its turn.
  const file = held(load);
  let last: Promise<C>;
  const [inUrgent, inCalm] = [inTime(() => (last = file(true)), URGENT_MS), inTime(() => (last = file()), CALM_MS)];
  return async function eitherWay<T>(urgent: boolean, ask: (code: C) => Promise<T>, server: () => Promise<T>): Promise<T> {
    const within = (urgent ? inUrgent : inCalm)();
    // One try for each question: a late file may still come.
    const again = last;
    const code = await within;
    if (code) return ask(code);
    again.catch(() => {}); // it's waited for below, maybe
    let own: Promise<T> | undefined;
    const through = () => (own ??= again.then(ask));
    const asked = server();
    const ours = asked.catch(async (err: unknown) => {
      // "Not a question I can answer" stays the answer.
      if ((err instanceof HttpError && err.status === 400) || !(await soon(again, LAST_MS))) throw err;
      return through().catch(() => {
        throw err;
      });
    });
    // Not both at once for the warning map: what the browser's own way hands over in parts would take the place of our server's whole one.
    if (!urgent) return ours;
    // One question has one answer: once it's there, the other way isn't begun any more, and what it still brings is
    // dropped. So an old list can't come after a new one here. Of the lists of two questions, the page keeps the newer
    // (lib/warnings-age: `newest`).
    let done = false;
    return Promise.race([ours, again.then(() => (done ? asked : through())).catch(() => ours)]).finally(() => (done = true));
  };
}
