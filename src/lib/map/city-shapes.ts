/**
 * The buildings of one map tile as shapes for the graphics chip, to cast shadows with: its walls, and its roofs in
 * triangles. Read from the tile the map has loaded and draws its buildings from (./buildings-3d), so nothing more is
 * asked for, and what stands there and what throws a shadow are the same. Pure.
 */
import earcut from "earcut";
import { readTile, type Feature, type Props } from "../own-map/mvt";
import { GUESSED_HEIGHT } from "./buildings-3d";

/** A wall: x0 y0 x1 y1 (tile units), base, top (decimeters). */
export const WALL_NUMBERS = 6;
/** A roof's corner: x y (tile units), height (decimeters). */
export const ROOF_NUMBERS = 3;
export interface CityShapes {
  walls: Int16Array<ArrayBuffer>;
  roofs: Int16Array<ArrayBuffer>;
  triangles: Uint32Array<ArrayBuffer>;
  /** Tile units a side. */
  extent: number;
}

/** Reads the tile's whole numbers one after the other: seven bits a byte. */
function numbers(b: Uint8Array) {
  const r = {
    at: 0,
    next: () => {
      let [v, k] = [0, 1];
      for (;;) {
        const c = b[r.at++] ?? 0;
        v += (c & 127) * k;
        if (c < 128) return v;
        k *= 128;
      }
    },
  };
  return r;
}

/** An area's rings, x and y after each other, without the first corner again at the end. */
export function ringsOf(shape: Uint8Array): number[][] {
  const out: number[][] = [];
  let ring: number[] = [];
  let [x, y] = [0, 0];
  const r = numbers(shape);
  while (r.at < shape.length) {
    const command = r.next();
    const [what, n] = [command & 7, command >> 3];
    if (what === 7) continue;
    if (what === 1) out.push((ring = []));
    for (let i = 0; i < n; i++) {
      const [a, b] = [r.next(), r.next()];
      ring.push((x += (a >> 1) ^ -(a & 1)), (y += (b >> 1) ^ -(b & 1)));
    }
  }
  return out.filter((r) => r.length >= 6);
}

/** Twice the area, with the sign of the way it runs round. */
function turn(r: readonly number[]): number {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return sum;
}

const first = (p: Props, names: readonly string[]) => {
  for (const n of names) if (p[n] !== undefined && Number.isFinite(Number(p[n]))) return Number(p[n]);
  return null;
};
/** As buildingTop and buildingFoot say it to the map, and what its filter leaves out. Null: it isn't drawn. */
export function heightsOf(f: Pick<Feature, "type" | "props">): { foot: number; top: number } | null {
  const p = f.props;
  if (f.type !== 3 || Number(p.p) === 1 || p.hide_3d === true) return null;
  const top = first(p, ["h", "height", "render_height"]) ?? GUESSED_HEIGHT;
  return { foot: Math.min(top, first(p, ["m", "min_height", "render_min_height"]) ?? 0), top };
}

/** MapLibre hands some tiles over with nothing but zeros after their end. */
export function withoutRest(b: Uint8Array): Uint8Array {
  const r = numbers(b);
  for (;;) {
    const from = r.at;
    // A tile has layers and nothing else.
    if (from >= b.length || r.next() !== 26) return b.subarray(0, from);
    const long = r.next();
    r.at += long;
  }
}

export function cityShapes(tile: ArrayBuffer, layer: string): CityShapes {
  const walls: number[] = [];
  const roofs: number[] = [];
  const triangles: number[] = [];
  let extent = 4096;
  for (const l of readTile(withoutRest(new Uint8Array(tile)), (name) => name === layer)) {
    extent = l.extent;
    for (const f of l.features) {
      const h = heightsOf(f);
      if (!h) continue;
      const [foot, top] = [Math.round(h.foot * 10), Math.min(32_767, Math.round(h.top * 10))];
      const rings = ringsOf(f.shape);
      const outside = Math.sign(turn(rings[0] ?? []));
      let area: number[][] = [];
      const roof = () => {
        if (!area.length) return;
        const flat = area.flat();
        const holes: number[] = [];
        for (let i = 0, n = 0; i < area.length - 1; i++) holes.push((n += area[i]!.length / 2));
        const from = roofs.length / ROOF_NUMBERS;
        for (let i = 0; i < flat.length; i += 2) roofs.push(flat[i]!, flat[i + 1]!, top);
        for (const corner of earcut(flat, holes)) triangles.push(from + corner);
      };
      for (const r of rings) {
        if (Math.sign(turn(r)) === outside) {
          roof();
          area = [r];
        } else area.push(r);
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) walls.push(r[j]!, r[j + 1]!, r[i]!, r[i + 1]!, foot, top);
      }
      roof();
    }
  }
  return { walls: Int16Array.from(walls), roofs: Int16Array.from(roofs), triangles: Uint32Array.from(triangles), extent };
}
