import { HttpError } from "../api/http";

/**
 * How many requests our server has open to one service at a time, in three lines:
 *  - what everybody shares (the national warnings, the storm cells): first, and some turns are only for it;
 *  - one place's own (its warnings, its forecaster's notes). When the National Weather Service doesn't answer browsers,
 *    thousands of them ask our server for theirs instead. Nobody is to be without them, so there are many turns, and
 *    fewer only for a while after the service itself said it's too much;
 *  - what a visitor picks (`picked`: one alert, an old text, the past): a few turns, when nobody else is waiting.
 * Who can't have a turn in time is told so. (Each copy of this module counts for itself; Next.js's routes have their own.)
 */
export const SLOTS = 200;
export const PLACE_SLOTS = 190;
export const PICKED_SLOTS = 8;
/** After the service refused one (429 or 403), in all and for places. */
export const FEWER_SLOTS = 30;
export const FEWER_PLACE_SLOTS = 24;
export const FEWER_FOR_MS = 60_000;
/** With a second or two for the answer, that's within the 15 seconds a browser waits. */
export const MAX_WAIT_MS = 10_000;
const LINES = ["shared", "place", "picked"] as const;
type Line = (typeof LINES)[number];
export const MAX_WAITING: Record<Line, number> = { shared: 100, place: 2_000, picked: 100 };
/** Asked for one place, address or map section, not for everybody. */
const FOR_ONE_PLACE = /[?&](point|bbox|bbox\.xmin|geometry|lat|latitude|address|params)=|\/points\//i;

/** No turn to be had. Having waited, it isn't worth waiting all over again. */
class NoTurn extends HttpError {}
export const gotNoTurn = (err: unknown): boolean => err instanceof NoTurn;

interface Turns {
  open: Record<Line, number>;
  waiting: Record<Line, (() => void)[]>;
  /** Few turns until then: the service refused one. */
  fewerUntil: number;
}
const turns = new Map<string, Turns>();

/** Whether the next one of this line may start. */
function free(t: Turns, line: Line): boolean {
  const few = Date.now() < t.fewerUntil;
  const { shared, place, picked } = t.open;
  if (line === "picked") return picked < PICKED_SLOTS && shared + place + picked < (few ? FEWER_PLACE_SLOTS : PLACE_SLOTS);
  if (line === "place") return place + shared < (few ? FEWER_PLACE_SLOTS : PLACE_SLOTS);
  return shared + place < (few ? FEWER_SLOTS : SLOTS);
}

export async function inTurn<T>(url: string, run: () => Promise<T>, picked = false): Promise<T> {
  if (typeof window !== "undefined") return run(); // in a test
  const { host } = new URL(url);
  let t = turns.get(host);
  if (!t) turns.set(host, (t = { open: { shared: 0, place: 0, picked: 0 }, waiting: { shared: [], place: [], picked: [] }, fewerUntil: 0 }));
  const { open, waiting } = t;
  const line: Line = picked ? "picked" : FOR_ONE_PLACE.test(url) ? "place" : "shared";
  const queue = waiting[line];
  if (queue.length || !free(t, line)) {
    const busy = () => new NoTurn(`Too many requests to ${host} at the moment`, 503, url);
    if (queue.length >= MAX_WAITING[line]) throw busy();
    // Whoever hands over the turn has counted it already.
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        queue.splice(queue.indexOf(go), 1);
        reject(busy());
      }, MAX_WAIT_MS);
      queue.push(go);
    });
  } else open[line]++;
  try {
    return await run();
  } catch (err) {
    if (err instanceof HttpError && (err.status === 429 || err.status === 403)) t.fewerUntil = Date.now() + FEWER_FOR_MS;
    throw err;
  } finally {
    open[line]--;
    for (const l of LINES)
      while (waiting[l].length && free(t, l)) {
        open[l]++;
        waiting[l].shift()!();
      }
    if (LINES.every((l) => !open[l] && !waiting[l].length) && Date.now() >= t.fewerUntil) turns.delete(host);
  }
}

/** Whether questions about places are getting few turns from this service or none for now, and how many wait for one. */
export function crowded(host: string): { few: boolean; waiting: number } {
  const t = turns.get(host);
  return { few: !!t && Date.now() < t.fewerUntil, waiting: t?.waiting.place.length ?? 0 };
}
