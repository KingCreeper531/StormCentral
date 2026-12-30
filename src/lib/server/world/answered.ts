/** What the helper process hands to the app of a source's warnings. */
import type { WeatherAlert } from "../../api/types";
import { encodePack } from "../../hazard-packs";
import type { Exact } from "../../world/shape";
import type { CountryRead, IssuerWords, WorldWarning } from "../../world/types";
import type { Got } from "./gather";
import type { Trail } from "./stay";

/** `dir`: where the last good lists are kept over a restart, null for nowhere. `kept`: not the source is asked, but what is kept of it. */
export type Asked = { source: string; now: number; dir: string | null; kept?: true; /** Only its files that didn't come with the last list. */ again?: true };
export type Answered =
  | { source: string; failed: string; waitMs?: number }
  | {
      source: string;
      read: CountryRead;
      /** Without their shapes, which only the pack has. */
      warnings: WorldWarning[];
      /** [west, south, east, north] around all shapes as they came, also those the map can't show; null without any. */
      box: readonly [number, number, number, number] | null;
      pack: Uint8Array<ArrayBuffer>;
      /** The shapes as they were drawn, by the warning's id. Only our server has these. */
      exact: Record<string, Exact>;
      /** What each of them lies in: [west, south, east, north]. */
      boxes: Record<string, readonly [number, number, number, number]>;
      /** By the warning's id. */
      words: Record<string, IssuerWords[]>;
      /** Of those that only stay (./stay): when a list was last read that had them. An older version of the app passes over it. */
      stayed?: Record<string, number>;
      /** Some of its files didn't come: worth asking for again soon. */
      missing?: true;
      /** One came that we didn't have, or one is missing that wasn't before. */
      came?: true;
      anew?: true;
      /** Its server wants to be left alone for so long. */
      waitMs?: number;
      /** For the next start (./stay): the app never gets it. */
      trail?: Trail;
      /** Its list named nothing, all of a sudden: the one before stays the kept one. */
      empty?: true;
      /** Of a list that was kept: since when its source's has had nothing in it, epoch ms. */
      emptySince?: number;
      /** Why it couldn't be kept for the next start. */
      unkept?: string;
    };

/** More than a continent's worst day so far. What's beyond is counted as unread, never silently left out. */
const WARNINGS_MOST = 3_000;
function around(shape: Exact): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [ring] of shape)
    for (let i = 0; i < ring!.length; i += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], ring![i]!), Math.min(box[1], ring![i + 1]!), Math.max(box[2], ring![i]!), Math.max(box[3], ring![i + 1]!)];
  return box;
}

export function answered(id: string, { read, out, ...rest }: Got): Exclude<Answered, { failed: string }> {
  // Those that only stay go first where there are too many.
  const stays = (o: Got["out"][number]) => !!rest.stayed && o.warning.id in rest.stayed;
  const most = new Set(out.length > WARNINGS_MOST ? [...out.filter((o) => !stays(o)), ...out.filter(stays)].slice(0, WARNINGS_MOST) : out);
  const kept = out.filter((o) => most.has(o));
  // By the shapes as they came: a splinter that the map leaves out can lie far from all that is drawn.
  const boxes = kept.filter((o) => o.exact.length).map((o) => around(o.exact));
  const pick = (i: 0 | 1 | 2 | 3, how: (...n: number[]) => number) => boxes.reduce((a, b) => how(a, b[i]), boxes[0]![i]);
  return {
    source: id,
    read: { ...read, unread: read.unread + out.length - kept.length },
    warnings: kept.map((o) => ({ ...o.warning, ...(o.warning.area && { area: { ...o.warning.area, geometry: null as never } }) })),
    box: boxes.length ? [pick(0, Math.min), pick(1, Math.min), pick(2, Math.max), pick(3, Math.max)] : null,
    // The map's packs keep an outline and whatever stands beside it: here only what the map draws by.
    pack: encodePack(kept.filter((o) => o.warning.area).map(({ warning: w }) => ({ id: w.id, geometry: w.area!.geometry }) as unknown as WeatherAlert)),
    exact: Object.fromEntries(kept.filter((o) => o.exact.length).map((o) => [o.warning.id, o.exact])),
    boxes: Object.fromEntries(kept.filter((o) => o.exact.length).map((o) => [o.warning.id, around(o.exact)])),
    words: Object.fromEntries(kept.map((o) => [o.warning.id, o.words])),
    ...rest,
  };
}
