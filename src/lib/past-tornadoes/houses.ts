/**
 * The houses along a past tornado's path in the color of the rating there, for the map in 3D: each has the rating of the
 * block, outline or stretch it stands in, the one that is drawn on the ground under it, never one of its own. The houses
 * are today's, from the map's own tiles; `e` is written into those as they come.
 */
import type { LatLon } from "../geo";
import { readTile, writeTile } from "../own-map/mvt";
import { BLOCK_M, type PastTornado } from "./format";
import { lengths, nearestOn, plane } from "./line";
import { momentAt, ribbon, strongest } from "./view";

export interface Shape {
  /** 0 to 5, -1: fewer than three ratings. */
  rating: number;
  ring: LatLon[];
}

/** What the map draws of the ratings, as close in as it goes. `gap`: metres between two blocks, to tell them apart on the ground. */
export function shapes(x: PastTornado, blocks: boolean, gap = 10): Shape[] {
  if (!x.path) return [];
  if (!blocks) return x.outlines.length ? x.outlines : ribbon(x);
  const geo = plane(x.path[0]!);
  return (x.b ?? []).map(([i, j, ...n]) => {
    const [a, b, side] = [i! * BLOCK_M + gap / 2, j! * BLOCK_M + gap / 2, BLOCK_M - gap];
    return { rating: n.length - 1, ring: [geo.from([a, b]), geo.from([a + side, b]), geo.from([a + side, b + side]), geo.from([a, b + side]), geo.from([a, b])] };
  });
}

/** How much a stretch and its two neighbours on each side count. */
const AROUND = [1, 2, 3, 2, 1];
/** The minute it was where most stretches side by side have its strongest rating. Null where the survey's file has too few ratings to say. */
export function minuteOfMost(x: PastTornado): number | null {
  const top = strongest(x);
  if (!top || !x.s) return null;
  const s = x.s;
  const most = [...s].map((_, i) => ({ i, n: AROUND.reduce((a, k, j) => a + (s[i + j - 2] === String(top.rating) ? k : 0), 0) })).sort((a, b) => b.n - a.n || a.i - b.i)[0]!;
  // Where people were hurt, the map doesn't fly to the one place with the worst damage.
  if (x.h && most.n < AROUND[2]! + AROUND[1]!) return null;
  const share = (most.i + 0.5) / s.length;
  const off = (m: number) => Math.abs((momentAt(x, m)?.share ?? Infinity) - share);
  return Array.from({ length: x.d[1] - x.d[0] + 1 }, (_, i) => x.d[0] + i).reduce((a, m) => (off(m) < off(a) ? m : a));
}

/**
 * What the ground at a place on the path says: its stretch's strongest rating (-1: too few), and whether single blocks
 * beside that stretch were rated lower. The houses there all have the stretch's color.
 */
export function stretchAt(x: PastTornado, share: number): { rating: number; less: boolean } | null {
  if (!x.path || !x.s) return null;
  const n = x.s.length;
  const i = Math.min(n - 1, Math.floor(share * n));
  const rating = x.s[i] === "." ? -1 : Number(x.s[i]);
  const line = x.path.map(plane(x.path[0]!).to);
  const along = lengths(line);
  const less = (x.b ?? []).some(([a, b, ...counts]) => counts.length - 1 < rating && Math.min(n - 1, Math.floor((nearestOn(line, along, [(a! + 0.5) * BLOCK_M, (b! + 0.5) * BLOCK_M]).s / along.at(-1)!) * n)) === i);
  return { rating, less };
}

/** Whether the blocks show more than the stretches: only where the survey rated much, as in Moore. Elsewhere they're single islands. */
export const manyBlocks = (x: PastTornado) => (x.b?.length ?? 0) >= 3 * [...(x.s ?? "")].filter((c) => c !== ".").length && !!x.b?.length;

const inside = (p: LatLon, r: readonly LatLon[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i]!.lat > p.lat !== r[j]!.lat > p.lat && p.lon < ((r[j]!.lon - r[i]!.lon) * (p.lat - r[i]!.lat)) / (r[j]!.lat - r[i]!.lat) + r[i]!.lon) c = !c;
  return c;
};

/** The middle of the box around an area of a tile, in the tile's own numbers. */
export function middleOf(shape: Uint8Array): [number, number] {
  let [i, x, y] = [0, 0, 0];
  let [west, east, north, south] = [Infinity, -Infinity, Infinity, -Infinity];
  const int = () => {
    let [v, k] = [0, 1];
    for (;;) {
      const b = shape[i++] ?? 0;
      v += (b & 127) * k;
      if (b < 128) return v;
      k *= 128;
    }
  };
  const step = () => {
    const n = int();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  while (i < shape.length) {
    const command = int();
    if ((command & 7) === 7) continue;
    for (let n = command >> 3; n > 0 && i < shape.length; n--) {
      x += step();
      y += step();
      [west, east, north, south] = [Math.min(west, x), Math.max(east, x), Math.min(north, y), Math.max(south, y)];
    }
  }
  return [(west + east) / 2, (north + south) / 2];
}

/** Fewer houses than this on a block or stretch keep their gray: a color on two or three would point at them. */
export const FEW_HOUSES = 10;
/** On a stretch of open country where people were hurt or died even a dozen are two or three farms: there it takes a neighborhood. */
export const NEIGHBORHOOD = 30;
export const leastHouses = (x: Pick<PastTornado, "h">, blocks: boolean) => (x.h && !blocks ? NEIGHBORHOOD : FEW_HOUSES);

/** A tile of houses with `e`, the rating of the ground each stands on, on those that stand on any. The strongest, where outlines lie in each other. Counted in
 * this tile: where the rest of a stretch lies in the next one a few too many stay gray, never too few. */
export function rateHouses(tile: Uint8Array, [z, x, y]: readonly [number, number, number], shown: readonly Shape[], least: number): Uint8Array {
  const n = 2 ** z;
  const at = (u: number, v: number): LatLon => ({ lon: ((x + u) / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v)) / n))) * 180) / Math.PI });
  const [nw, se] = [at(-0.05, -0.05), at(1.05, 1.05)];
  const here = shown
    .filter((s) => s.rating >= 0 && s.ring.some((p) => p.lon >= nw.lon) && s.ring.some((p) => p.lon <= se.lon) && s.ring.some((p) => p.lat <= nw.lat) && s.ring.some((p) => p.lat >= se.lat))
    .sort((a, b) => b.rating - a.rating);
  if (!here.length || !tile.length) return tile;
  const layers = readTile(tile);
  const of = new Map<object, Shape>();
  const count = new Map<Shape, number>();
  for (const l of layers)
    for (const f of l.features) {
      if (f.type !== 3) continue;
      const [u, v] = middleOf(f.shape);
      const on = here.find((s) => inside(at(u / l.extent, v / l.extent), s.ring));
      if (!on) continue;
      of.set(f, on);
      // A part of a building is no house of its own.
      if (f.props.kind !== "building_part") count.set(on, (count.get(on) ?? 0) + 1);
    }
  const rated = (f: object) => {
    const on = of.get(f);
    return on && (count.get(on) ?? 0) >= least ? on.rating : null;
  };
  return writeTile(
    layers.map((l) => ({
      ...l,
      features: l.features.map((f) => {
        const e = rated(f);
        return e == null ? f : { ...f, props: { ...f.props, e } };
      }),
    })),
  );
}
