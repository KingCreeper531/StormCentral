/**
 * Which GOES pictures NASA really has. GIBS gets them some 20 to 50 minutes after their time, piece by piece within a minute
 * or two, with holes that close later or never. Its map service (WMS) answers with a see-through picture for one it hasn't
 * got, which on the map would pass for a sky without clouds, and its list of times names pictures long before they're there.
 * Its tiles (WMTS) say 404. So each picture's tile of the whole Earth is asked for by its headers alone, and only those that
 * are there go on the map.
 */
import { satelliteSlot, SLOT_MS, tileUrlFor } from "./satellite";

/** One that isn't there yet is asked for again after this long. */
export const THERE_AGAIN_MS = 3 * 60_000;
/** After an error sooner, and each time later: with NASA down every open page asks for a dozen pictures. */
export const THERE_RETRY_MS = [30_000, 60_000, 120_000, 300_000] as const;
/** A new picture's first tile is there up to two minutes before its last: so long it waits. */
export const WHOLE_MS = 2 * 60_000;
/** One this old has long been whole: it doesn't wait. */
const OLD_MS = 45 * 60_000;
/** How many pictures further back are looked at: the newest is often 40 minutes old, with a hole before it. */
const BACK = 5;

/** What is known of one picture: when its first tile was seen, and whether it may go on the map. */
export interface There {
  slot: number;
  since: number | null;
  there: boolean;
}

/** After asking for `slot`: `found` whether its first tile is there. */
export function seen(slot: number, found: boolean, now: number, before?: There): There {
  const since = found ? (before?.since ?? now) : null;
  return { slot, since, there: since !== null && (now - slot >= OLD_MS || now - since >= WHOLE_MS) };
}

/** When to ask again; never once it may go on the map. `errors`: how many there were, when the last answer was one. */
export const askNext = (t: There | undefined, errors: number): number | false => (t?.there ? false : errors ? THERE_RETRY_MS[Math.min(errors, THERE_RETRY_MS.length) - 1]! : t?.since ? WHOLE_MS + 1_000 : THERE_AGAIN_MS);

/** The address of its one tile of the whole Earth. */
export const firstTile = (layer: string, slot: number) => tileUrlFor(layer, slot).replace("{z}/{y}/{x}", "0/0/0");

/** The newest picture there is at `slot`, or null. */
export const newestAt = (have: readonly number[], slot: number) => have.findLast((h) => h <= slot) ?? null;

const slotsOf = (times: readonly number[]) => [...new Set(times.filter(Number.isFinite).map((t) => satelliteSlot(t)))].sort((a, b) => a - b);

/** The pictures to ask about for a loop's times: its own, and some before the first and the last for where those aren't there. */
export function slotsToAsk(times: readonly number[], max: number): number[] {
  const own = slotsOf(times).slice(-max);
  const out = new Set(own);
  for (const s of [own[0], own.at(-1)]) if (s !== undefined) for (let i = 1; i <= BACK; i++) out.add(s - i * SLOT_MS);
  return [...out].sort((a, b) => a - b);
}

/** The pictures for a loop's times out of those there are, oldest first, the newest `max`. */
export function picturesFor(times: readonly number[], have: readonly number[], max: number): number[] {
  const out = slotsOf(times).flatMap((s) => newestAt(have, s) ?? []);
  return [...new Set(out)].slice(-max);
}
