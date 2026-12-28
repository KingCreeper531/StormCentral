/**
 * Puts a storm where it is on the map: a block of cells in the map's own meters, each asking the beams what they saw at
 * its place and height. One scale for all three directions, so a storm is as tall beside a city as it was. Between two
 * radials, gates and beams it's worked out from both sides; what no beam was near stays open. Pure; the layer that draws
 * it is components/map/layers/storm-3d-layer.ts.
 */
import { haversineKm, type LatLon } from "../geo";
import { azimuthIndex, slantRange, type Sweep } from "./nexrad/sweep";
import { polarOf } from "./nexrad/sweep-read";
import { volumePoints } from "./volume-points";
import { focusFromRadar, topOf, type VolumeOptions, type VolumePoints } from "./volume3d";

const R_EARTH_M = 6_371_008.8;
/** The map's own earth is a little bigger: its circumference at the equator is 1 there. */
const AROUND_M = 2 * Math.PI * 6_378_137;
const DEG = Math.PI / 180;
/** How wide a WSR-88D's beam is, as an angle: so tall is what each beam tells of, and what none saw stays open. */
export const BEAM_RAD = 0.95 * DEG;

/** Web Mercator, 0 to 1 from the northwest corner, and how much of that a meter is there. */
export function mercator({ lat, lon }: LatLon): { x: number; y: number; perM: number } {
  const s = Math.sin(lat * DEG);
  return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI), perM: 1 / (AROUND_M * Math.cos(lat * DEG)) };
}

/** The other way: latitude and longitude of a spot on it. */
export function placeOn(x: number, y: number): [lat: number, lon: number] {
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / DEG, (x - 0.5) * 360];
}

/** A storm as a block of see-through cells, in the map's own meters. */
export interface StormOverMap {
  /** The middle of its floor, where the block is counted from. */
  origin: LatLon;
  /** Cells east, south and up. */
  size: readonly [number, number, number];
  /** Meters from one to the next along the ground, and up: the same meters, so nothing is stretched. */
  stepM: number;
  upM: number;
  /** The middle of the lowest cells, meters over the sea. */
  bottomM: number;
  /**
   * Four bytes a cell. How much of it holds echo (1), times the echo on the scale of `palette` (0): kept multiplied, so
   * that an edge fades out in its own color and not through those of weaker rain. How much light gets there (2). And how much
   * of 1 the radar measured (3): the rest is worked out from the beams above and below.
   */
  cells: Uint8Array;
  /** One byte for each block of COARSE cells: whether there's anything in or right beside it. */
  coarse: Uint8Array;
  /** 256 colors, red, green, blue and 255, from 0 to TOP_DBZ. */
  palette: Uint8Array;
}
export const COARSE = 8;
export const TOP_DBZ = 80;
/** How many coarse blocks that is each way. */
export const coarseSize = (size: StormOverMap["size"]) => size.map((n) => Math.ceil(n / COARSE)) as [number, number, number];

/** Fewer gates than this within a cell of so many kilometers and the eight around it, over all beams, are specks: ground, birds, noise. */
const SPECK = { gates: 40, km: 1.5 };

const speckCell = (xKm: number, yKm: number) => (Math.floor(xKm / SPECK.km) + 4096) * 8192 + Math.floor(yKm / SPECK.km) + 4096;
/** Where there's more than lone specks (which hanging over a city in 3D would look like things): cells of SPECK.km around the storm's middle. */
function storms(p: VolumePoints): ReadonlySet<number> {
  const n = new Map<number, number>();
  for (let i = 0; i < p.count; i++) {
    const k = speckCell(p.positions[3 * i]!, p.positions[3 * i + 1]!);
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  const some = new Set<number>();
  for (const k of n.keys()) {
    let around = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) around += n.get(k + a * 8192 + b) ?? 0;
    // Thinned both ways there are fewer of them.
    if (around * p.stride ** 2 >= SPECK.gates) some.add(k);
  }
  return some;
}

/**
 * The highest echo of `min` dBZ and more, km over the sea, and whether the storm may go on above it: close to a radar its
 * steepest beam passes under a tall storm's top. `steepest`: that beam's angle, degrees.
 */
export function topSeen(p: VolumePoints, min: number, steepest: number): { km: number; more: boolean } | null {
  let best = -1;
  for (let i = 0; i < p.count; i++) if (p.values[i]! >= min && (best < 0 || p.positions[3 * i + 2]! > p.positions[3 * best + 2]!)) best = i;
  if (best < 0) return null;
  const [x, y, z] = [p.positions[3 * best]!, p.positions[3 * best + 1]!, p.positions[3 * best + 2]!];
  const away = Math.hypot(x - p.radar.x, y - p.radar.y);
  // The earth falls away under the beam (4/3 of its radius, as everywhere here).
  const angle = Math.atan2(z - p.radar.z - away ** 2 / ((8 / 3) * (R_EARTH_M / 1000)), away) / DEG;
  return { km: z, more: angle > steepest - 0.5 };
}

/** With more than this many beams' room open between two of them nothing is worked out: too far apart to guess. */
const MOST_BEAMS_OPEN = 2;
/** The storm fades out over so many of the last kilometers. */
const EDGE_KM = 9;
/** What's worked out between two beams is drawn this much thinner than what was measured, where there's room between them for two cells or more: less can't be told apart. */
const WORKED_OUT = 0.8;
/** The light comes from the southwest, half way up; per kilometer of the strongest echo so much of it is lost. */
const LIGHT = { east: -0.55, south: 0.45, loss: 0.55, least: 0.12, relief: 0.4 };
const HEIGHTS = [1 / 6, 1 / 2, 5 / 6];
/** Room over the highest echo. */
const ROOM_KM = 1;

/** One beam's echo over a spot. */
interface Seen {
  /** Its middle, km over the sea, and half of how tall it is there. */
  z: number;
  half: number;
  dbz: number;
  /** How much of what's around the spot has echo, 0 to 1. */
  part: number;
}

/** Looks a sweep up at a spot, between its radials and gates. */
function reader(s: Sweep, threshold: number) {
  const lut = azimuthIndex(s);
  const table = Float32Array.from(s.table, (v) => (v >= threshold ? v : NaN));
  const EARTH = ((4 / 3) * R_EARTH_M) / 1000;
  const e = s.elevation * DEG;
  return (km: number, az: number): Seen | null => {
    const slant = slantRange(km, s.elevation);
    const g = (slant - s.firstGateKm) / s.gateKm;
    if (!(g > -0.5 && g < s.nGates - 0.5)) return null;
    const bin = (a: number) => lut[Math.floor((((a % 360) + 360) % 360) * 10) % 3600]!;
    const r = bin(az);
    if (r < 0) return null;
    const wide = s.azWidth[r]!;
    const off = (((az - s.azStart[r]! - wide / 2 + 540) % 360) + 360) % 360 - 180;
    const beside = bin(az + Math.sign(off) * wide);
    const across = beside < 0 ? 0 : Math.min(1, Math.abs(off) / wide);
    const g0 = Math.max(0, Math.floor(g));
    const along = Math.min(1, Math.max(0, g - g0));
    let part = 0;
    let sum = 0;
    for (const [row, a] of [[r, 1 - across], [beside, across]] as const)
      for (const [gate, b] of [[g0, 1 - along], [Math.min(s.nGates - 1, g0 + 1), along]] as const) {
        if (!(a * b > 0)) continue;
        const v = table[s.data[row * s.nGates + gate]!]!;
        if (v === v) {
          part += a * b;
          sum += a * b * v;
        }
      }
    const z = s.heightM / 1000 + Math.sqrt(slant ** 2 + EARTH ** 2 + 2 * slant * EARTH * Math.sin(e)) - EARTH;
    return { z, half: (slant * BEAM_RAD) / 2, dbz: part ? sum / part : 0, part };
  };
}

/** How much a beam tells of a height `off` km from its middle: all of it, and gone by its edge. */
const inBeam = (off: number, half: number, soft: number) => Math.min(1, Math.max(0, (half + soft / 2 - Math.abs(off)) / soft));

/** What the beams over one spot, from the lowest up, say of a height: echo, how much there is, and how much of that was measured. */
export function atHeight(beams: readonly Seen[], z: number, soft: number): { dbz: number; part: number; measured: number } {
  let above = beams.findIndex((b) => b.z > z);
  if (above < 0) above = beams.length;
  const [low, high] = [beams[above - 1], beams[above]];
  const own = (b: Seen | undefined) => (b ? inBeam(z - b.z, b.half, soft) * b.part : 0);
  const [a, b] = [own(low), own(high)];
  const measured = Math.max(a, b);
  if (low?.part && high?.part && high.z - low.z <= (MOST_BEAMS_OPEN + 1) * (low.half + high.half)) {
    const up = (z - low.z) / (high.z - low.z || 1);
    const both = low.part * (1 - up) + high.part * up;
    return { dbz: low.dbz + (high.dbz - low.dbz) * up, part: Math.max(measured, both * (1 - (1 - WORKED_OUT) * Math.min(1, Math.max(0, high.z - high.half - low.z - low.half) / (2 * soft)))), measured };
  }
  return { dbz: a >= b ? (low?.dbz ?? 0) : high!.dbz, part: measured, measured };
}

/** The scale's colors from 0 to TOP_DBZ. */
function paletteOf({ stops }: VolumeOptions["scale"]): Uint8Array {
  const rgb = stops.map((s) => [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16)));
  const out = new Uint8Array(1024).fill(255);
  for (let k = 0; k < 256; k++) {
    const v = (k / 255) * TOP_DBZ;
    const i = Math.max(0, stops.findLastIndex((s) => s.value <= v));
    const next = Math.min(stops.length - 1, i + 1);
    const t = next === i ? 0 : Math.min(1, Math.max(0, (v - stops[i]!.value) / (stops[next]!.value - stops[i]!.value)));
    for (let c = 0; c < 3; c++) out[4 * k + c] = rgb[i]![c]! + (rgb[next]![c]! - rgb[i]![c]!) * t;
  }
  return out;
}

/** The storm around `focus` as a block of cells. `across`: how many of them along the ground. */
export function stormOverMap(sweeps: readonly Sweep[], { focus, radiusKm, threshold, scale }: VolumeOptions, across: number, topKm: number, some: ReadonlySet<number> | null): StormOverMap {
  const beams = [...sweeps].sort((a, b) => a.elevation - b.elevation);
  const radar = beams[0]!;
  const middle = focusFromRadar(radar, focus);
  const o = mercator(focus);
  const stepM = (2 * radiusKm * 1000) / across;
  const stepKm = stepM / 1000;
  const size = [across, across, Math.max(2, Math.ceil((topKm + ROOM_KM) / stepKm))] as const;
  const [nx, ny, nz] = size;
  const cells = new Uint8Array(4 * nx * ny * nz);
  const read = beams.map((s) => reader(s, threshold));
  const layer = nx * ny;
  const [echo, held, saw] = [0, 0, 0].map(() => new Float32Array(layer * nz)) as [Float32Array, Float32Array, Float32Array];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [east, south] = [(i + 0.5) * stepM - radiusKm * 1000, (j + 0.5) * stepM - radiusKm * 1000];
      const out = Math.hypot(east, south) / 1000;
      const fade = Math.min(1, (radiusKm - out) / EDGE_KM);
      if (fade <= 0) continue;
      const { km, az } = polarOf(radar, ...placeOn(o.x + east * o.perM, o.y + south * o.perM));
      if (some && !some.has(speckCell(km * Math.sin(az * DEG) - middle.x, km * Math.cos(az * DEG) - middle.y))) continue;
      const seen: Seen[] = [];
      for (const r of read) {
        const b = r(km, az);
        if (b) seen.push(b);
      }
      if (!seen.some((b) => b.part)) continue;
      for (let k = 0; k < nz; k++) {
        // Three heights a cell: where the beams are as close together as the cells, one of them would hit or miss them by turns.
        let [part, sum, measured] = [0, 0, 0];
        for (const up of HEIGHTS) {
          const h = atHeight(seen, (k + up) * stepKm, stepKm);
          part += h.part / HEIGHTS.length;
          sum += (h.part * h.dbz) / HEIGHTS.length;
          measured += h.measured / HEIGHTS.length;
        }
        if (!part) continue;
        const c = k * layer + j * nx + i;
        echo[c] = sum * fade;
        held[c] = part * fade;
        saw[c] = measured * fade;
      }
    }
  for (const f of [echo, held, saw]) soften(f, size);
  for (let c = 0; c < held.length; c++) {
    if (held[c]! < 1 / 255) continue;
    cells[4 * c] = Math.round((255 * Math.min(held[c]! * TOP_DBZ, echo[c]!)) / TOP_DBZ);
    cells[4 * c + 1] = Math.round(255 * held[c]!);
    cells[4 * c + 3] = Math.round(255 * Math.min(1, saw[c]! / held[c]!));
  }
  shine(cells, echo, size, stepKm);
  return { origin: focus, size, stepM, upM: stepM, bottomM: stepM / 2, cells, coarse: coarseOf(cells, size), palette: paletteOf(scale) };
}

/** Each cell with half of its two neighbors, one way after the other. Else what differs from one to the next shows as fine stripes when it's drawn; it's no wider than a radar's beam. */
function soften(f: Float32Array, [nx, ny, nz]: StormOverMap["size"]) {
  for (const [step, n, others] of [[1, nx, [[nx, ny], [nx * ny, nz]]], [nx, ny, [[1, nx], [nx * ny, nz]]], [nx * ny, nz, [[1, nx], [nx, ny]]]] as const)
    for (let a = 0; a < others[0][1]; a++)
      for (let b = 0; b < others[1][1]; b++) {
        const from = a * others[0][0] + b * others[1][0];
        let before = f[from]!;
        for (let i = 0, c = from; i < n; i++, c += step) {
          const own = f[c]!;
          f[c] = (before + 2 * own + (i + 1 < n ? f[c + step]! : own)) / 4;
          before = own;
        }
      }
}

/** How much light gets to each cell: from above, one layer after the other, each asking the one over it a little towards the sun. */
function shine(cells: Uint8Array, echo: Float32Array, [nx, ny, nz]: StormOverMap["size"], stepKm: number) {
  const layer = nx * ny;
  let above = new Float32Array(layer).fill(1);
  let here = new Float32Array(layer);
  const way = stepKm * Math.hypot(1, LIGHT.east, LIGHT.south);
  for (let k = nz - 1; k >= 0; k--) {
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const [x, y] = [Math.min(nx - 1.001, Math.max(0, i + LIGHT.east)), Math.min(ny - 1.001, Math.max(0, j + LIGHT.south))];
        const [x0, y0] = [Math.floor(x), Math.floor(y)];
        const [u, v] = [x - x0, y - y0];
        const at = y0 * nx + x0;
        const comes = (above[at]! * (1 - u) + above[at + 1]! * u) * (1 - v) + (above[at + nx]! * (1 - u) + above[at + nx + 1]! * u) * v;
        const c = k * layer + j * nx + i;
        const thick = Math.min(1, echo[c]! / 55) ** 2;
        // Some always gets there, from all sides.
        here[j * nx + i] = LIGHT.least + (comes - LIGHT.least) * Math.exp(-LIGHT.loss * thick * way);
        // A side that faces the light, with weaker echo before it, is brighter, and one that turns away darker.
        const [si, sj, sk] = [Math.max(0, i - 1), Math.min(ny - 1, j + 1), Math.min(nz - 1, k + 1)];
        const faces = Math.max(-1, Math.min(1, (echo[c]! - echo[(sk * ny + sj) * nx + si]!) / 12));
        cells[4 * c + 2] = 255 * Math.min(1, comes * (1 - LIGHT.relief / 2 + (LIGHT.relief / 2) * faces) + 0.08 * (1 + faces));
      }
    [above, here] = [here, above];
  }
}

function coarseOf(cells: Uint8Array, size: StormOverMap["size"]): Uint8Array {
  const [nx, ny, nz] = size;
  const [cx, cy, cz] = coarseSize(size);
  const out = new Uint8Array(cx * cy * cz);
  const near = (i: number, n: number) => [Math.max(0, Math.floor((i - 1) / COARSE)), Math.min(n - 1, Math.floor((i + 1) / COARSE))] as const;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!cells[4 * ((k * ny + j) * nx + i) + 1]) continue;
        const [[x0, x1], [y0, y1], [z0, z1]] = [near(i, cx), near(j, cy), near(k, cz)];
        for (const z of [z0, z1]) for (const y of [y0, y1]) for (const x of [x0, x1]) out[(z * cy + y) * cx + x] = 255;
      }
  return out;
}

/** Some of the points. */
function only(p: VolumePoints, kept: readonly number[]): VolumePoints {
  if (kept.length === p.count) return p;
  const pick = <T extends Float32Array | Uint8Array>(from: T, to: T, each: number): T => {
    for (let j = 0; j < kept.length; j++) for (let k = 0; k < each; k++) to[j * each + k] = from[kept[j]! * each + k]!;
    return to;
  };
  return { ...p, count: kept.length, positions: pick(p.positions, new Float32Array(kept.length * 3), 3), colors: pick(p.colors, new Uint8Array(kept.length * 3), 3), sizes: pick(p.sizes, new Float32Array(kept.length), 1), values: pick(p.values, new Float32Array(kept.length), 1) };
}

export interface StormScan extends StormOverMap {
  /** topSeen for 18 dBZ, the weather service's echo top. */
  top: { km: number; more: boolean };
  /** The highest heavy rain (50 dBZ), km over the sea; null with none. */
  heavyKm: number | null;
  /** The radar's ground, km over the sea. */
  groundKm: number;
  /** How far the radar is, and how high over the radar's own ground the middle of its lowest beam passes there, km. */
  awayKm: number;
  lowestKm: number;
}

/** A volume's storm around a spot, ready for the map; null when there's none. `across`: how fine it's drawn. Runs in isosurface.worker.ts. */
export function stormScan(sweeps: readonly Sweep[], o: VolumeOptions & { across: number }): StormScan | null {
  const [first, last] = [sweeps[0], sweeps.at(-1)];
  if (!first || !last) return null;
  // What's said of it goes by every gate, however fine this device draws them.
  const all = volumePoints(sweeps, { ...o, fill: false, maxPoints: Infinity });
  const some = storms(all);
  const kept: number[] = [];
  for (let i = 0; i < all.count; i++) if (some.has(speckCell(all.positions[3 * i]!, all.positions[3 * i + 1]!))) kept.push(i);
  const every = only(all, kept);
  const top = topSeen(every, 18, last.elevation);
  if (!top) return null;
  const awayKm = haversineKm(first, o.focus);
  const lowestKm = awayKm * Math.tan(first.elevation * DEG) + awayKm ** 2 / ((8 / 3) * (R_EARTH_M / 1000));
  return { ...stormOverMap(sweeps, o, o.across, top.km, some), top, heavyKm: topOf(every, 50), groundKm: first.heightM / 1000, awayKm, lowestKm };
}
