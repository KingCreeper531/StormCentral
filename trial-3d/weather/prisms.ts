/**
 * The buildings of one tile as shapes for the graphics chip: its walls (for shadows and windows) and roofs (for shadows).
 * Read from the same tile the map draws, so nothing more is loaded.
 */
import earcut from "earcut";
import { readTile } from "../../src/lib/own-map/mvt";

/** Bytes of a wall: x0 y0 x1 y1 (tile units, int16), base and top (decimeters), seed, length (decimeters). */
export const WALL_BYTES = 16;
/** Bytes of a roof's corner: x y (int16), height (decimeters), nothing. */
export const ROOF_BYTES = 8;

export interface Prisms {
  buildings: number;
  walls: ArrayBuffer;
  nWalls: number;
  roofs: ArrayBuffer;
  corners: Uint32Array;
}

function varints(b: Uint8Array): number[] {
  const out: number[] = [];
  let v = 0;
  let k = 1;
  for (const c of b) {
    v += (c & 127) * k;
    if (c & 128) k *= 128;
    else {
      out.push(v);
      v = 0;
      k = 1;
    }
  }
  return out;
}

/** An area's rings, x and y after each other, without the first corner again at the end. */
export function rings(shape: Uint8Array): number[][] {
  const v = varints(shape);
  const out: number[][] = [];
  let ring: number[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < v.length; ) {
    const [what, n] = [v[i]! & 7, v[i]! >> 3];
    i++;
    if (what === 7) continue;
    if (what === 1) out.push((ring = []));
    for (let q = 0; q < n; q++) {
      const [a, b] = [v[i++]!, v[i++]!];
      x += (a >> 1) ^ -(a & 1);
      y += (b >> 1) ^ -(b & 1);
      ring.push(x, y);
    }
  }
  return out.filter((r) => r.length >= 6);
}

const turn = (r: number[]) => {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += (r[i]! - r[j]!) * (r[i + 1]! + r[j + 1]!);
  return sum;
};

/** `metersPerUnit`: how long a tile unit is on the ground there. */
export function prisms(tile: ArrayBuffer, metersPerUnit: number, layer = "buildings", height = "h", base = "m", unknown = 4): Prisms {
  const walls: number[] = [];
  const roofs: number[] = [];
  const corners: number[] = [];
  let buildings = 0;
  if (tile.byteLength)
    for (const l of readTile(new Uint8Array(tile), (n) => n === layer))
      for (const f of l.features) {
        // `p`: mapped in parts, which are in the tile themselves.
        if (f.type !== 3 || Number(f.props.p) === 1) continue;
        buildings++;
        const top = Math.min(65_535, Math.round((Number(f.props[height]) || unknown) * 10));
        const bottom = Math.min(top, Math.round((Number(f.props[base]) || 0) * 10));
        const all = rings(f.shape);
        if (!all.length) continue;
        // The same every time and on every device: from where the building stands in its tile.
        const seed = ((all[0]![0]! & 4095) * 31 + (all[0]![1]! & 4095) * 17 + top) & 65_535;
        const outside = Math.sign(turn(all[0]!));
        let group: number[][] = [];
        const roof = () => {
          if (!group.length) return;
          const flat = group.flat();
          const holes: number[] = [];
          for (let i = 0, at = 0; i < group.length - 1; i++) holes.push((at += group[i]!.length / 2));
          const from = roofs.length / 4;
          for (let i = 0; i < flat.length; i += 2) roofs.push(flat[i]!, flat[i + 1]!, top, 0);
          for (const c of earcut(flat, holes.length ? holes : undefined)) corners.push(from + c);
        };
        for (const r of all) {
          if (Math.sign(turn(r)) === outside) {
            roof();
            group = [r];
          } else group.push(r);
          for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
            const [x0, y0, x1, y1] = [r[j]!, r[j + 1]!, r[i]!, r[i + 1]!];
            const length = Math.round(Math.hypot(x1 - x0, y1 - y0) * metersPerUnit * 10);
            // Seen from outside, every wall runs the same way.
            if (length) walls.push(...(outside > 0 ? [x0, y0, x1, y1] : [x1, y1, x0, y0]), bottom, top, seed, Math.min(65_535, length));
          }
        }
        roof();
      }
  // Coordinates may be below zero: as two's complement they fit the same 16 bits.
  return { buildings, walls: Uint16Array.from(walls, (v) => v & 65_535).buffer, nWalls: walls.length / 8, roofs: Uint16Array.from(roofs, (v) => v & 65_535).buffer, corners: Uint32Array.from(corners) };
}
