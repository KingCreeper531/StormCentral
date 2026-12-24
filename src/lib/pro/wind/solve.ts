/**
 * The wind inside a storm from two radars: to the east, to the north and up
 * at every node of a grid that moves with the storm.
 *
 * A radar measures the wind along its beam, and the rain it sees falls. Two
 * beams that cross give the wind across the ground; the rising and sinking
 * air follows from mass: where air comes together below, it has to go up. All
 * of it is one least squares problem, each term divided by how far off it may
 * be (`TERMS`):
 *
 *  - Each measured wind is the wind at its own place, seen along its beam,
 *    with the rain's fall taken out. Four gates are averaged to 1 km. Nothing
 *    is put on a grid before: a measurement counts for the eight nodes around
 *    the place where it was made. That place is moved back by the storm's
 *    motion since the grid's time, radial by radial. A volume takes five
 *    minutes, in which a storm goes 6 km: without this the rising air is
 *    worthless (on a made-up storm its match falls from 0.97 to 0.47).
 *  - Air doesn't pile up: d(ρu)/dx + d(ρv)/dy + d(ρw)/dz = 0.
 *  - The wind is smooth: no big second differences.
 *  - Nothing goes through the ground or the top.
 *  - Where nothing is measured, a weak pull to the mean wind.
 *
 * The answer is only for places that both radars saw at a good angle
 * (`seenByBoth`). It's worked out, not measured: on steady made-up storms
 * updrafts come out up to half too weak. Too strong happens as well: when a
 * storm changes between the two scans, when gates near strong rotation are
 * unfolded wrong, or in fast shear without a storm (storm-wind.ts gives no
 * rising air there). Nothing smaller than about 4 km shows, so no tornado.
 *
 * The heavy part is in Stormy (../../stormy/kernels/wind.stormy). Pure; runs
 * in wind.worker.ts.
 */
import { bearingDeg, haversineKm, type LatLon } from "@/lib/geo";
import { wind as program } from "@/lib/stormy/kernels/wind";
import { gatePlaces } from "../nexrad/dealias";
import { azimuthIndex, R_EARTH_KM, type Sweep } from "../nexrad/sweep";
import { MS_TO_KT } from "../surface-look";
import { MIN_CROSSING_DEG } from "./radars";

/** Nodes across (as many up the map) and up, and km between them. */
export const ACROSS = 41;
export const LEVELS = 31;
export const STEP_KM = 1;
export const RISE_KM = 0.5;
export const HALF_KM = ((ACROSS - 1) / 2) * STEP_KM;
export const NODES = ACROSS * ACROSS * LEVELS;
const TOP_KM = (LEVELS - 1) * RISE_KM;
/** Air gets thinner with height: by e every so many km. */
const THIN_KM = 9.5;
const DEG = Math.PI / 180;
const KA = (4 / 3) * R_EARTH_KM;

/** How far off each term may be. */
export const TERMS = {
  /** A measured wind, m/s, and this share of its four gates' spread on top. */
  wind: 1.5,
  spread: 0.3,
  /** Air that piles up, 1/s. */
  mass: 7e-4,
  /** Second differences, m/s: of the wind across the ground, of the rising air, and with height. */
  smooth: 8,
  smoothUp: 20,
  smoothHeight: 1.5,
  /** The pull to the mean wind and to no rising air, m/s, at nodes without a measurement beside them; hardly any at the others. */
  mean: 12,
  meanUp: 25,
  measuredPull: 1e-4,
};
/** Weaker echo (dBZ) isn't rain that falls as expected. */
const MIN_DBZ = 5;
/** The answer is good enough when so much of what was off at the start is left. */
const ENOUGH = 1e-4;
const MOST_STEPS = 600;

/** The grid: where its middle is, how high the ground is (km above sea level), its time (epoch ms) and how the storm moves (m/s to the east and north). */
export interface WindFrame {
  center: LatLon;
  groundKm: number;
  at: number;
  motion: { east: number; north: number };
}

/** Winds measured along beams, in the grid's frame: km from its middle and above the ground. */
export interface Measured {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** The way the beam goes there: its parts to the east, to the north and up. */
  east: Float64Array;
  north: Float64Array;
  up: Float64Array;
  /** The air's wind along the beam, m/s, away from the radar: as measured, without the rain's fall. */
  along: Float64Array;
  /** How far off that may be, m/s. */
  error: Float64Array;
}

/** How fast rain falls (m/s) that gives an echo of `dbz`, `z` km up: faster in thin air. */
export const fallSpeed = (dbz: number, z: number) => 2.6 * 10 ** (0.0107 * dbz) * Math.exp((0.4 * z) / THIN_KM);

/** Where a radar is in the grid (km from its middle), and how much its north is turned there (degrees): north at the radar isn't quite north at the storm. */
function radarIn(frame: WindFrame, radar: LatLon) {
  const km = haversineKm(radar, frame.center);
  const back = bearingDeg(frame.center, radar);
  return { rx: km * Math.sin(back * DEG), ry: km * Math.cos(back * DEG), turn: back + 180 - bearingDeg(radar, frame.center) };
}

/**
 * One radar's volume (unfolded winds and reflectivity, knots and dBZ) as measured winds around the grid's middle. A tilt
 * without Nyquist velocities couldn't be unfolded: its winds may be whole folds off, so it's left out.
 */
export function measuredWinds(vel: readonly Sweep[], ref: readonly Sweep[], frame: WindFrame): Measured {
  const lists = Array.from({ length: 8 }, () => [] as number[]);
  const first = vel[0];
  if (first && ref.length) {
    const { rx, ry, turn } = radarIn(frame, first);
    for (const s of vel) {
      if (!s.nyquist) continue;
      const echo = ref.reduce((a, b) => (Math.abs(b.elevation - s.elevation) < Math.abs(a.elevation - s.elevation) ? b : a));
      if (Math.abs(echo.elevation - s.elevation) <= 0.3) tiltWinds(s, echo, frame, rx, ry, turn, lists);
    }
  }
  const [x, y, z, east, north, up, along, error] = lists.map((l) => Float64Array.from(l)) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
  return { x, y, z, east, north, up, along, error };
}

function tiltWinds(s: Sweep, echo: Sweep, frame: WindFrame, rx: number, ry: number, turn: number, lists: number[][]) {
  const azimuths = azimuthIndex(echo);
  const { ground, height, flat } = gatePlaces(s);
  const per = Math.max(1, Math.round(STEP_KM / s.gateKm));
  const middle = (per - 1) / 2;
  for (let r = 0; r < s.nRadials; r++) {
    const azimuth = (s.azStart[r]! + s.azWidth[r]! / 2) % 360;
    const er = azimuths[Math.floor(azimuth * 10) % 3600] ?? -1;
    if (er < 0) continue;
    const a = (azimuth + turn) * DEG;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    // Where the storm has moved since the grid's time (km).
    const seconds = (s.time - frame.at) / 1000 + (s.seconds?.[r] ?? 0);
    const [mx, my] = [(frame.motion.east * seconds) / 1000, (frame.motion.north * seconds) / 1000];
    for (let g = 0; g + per <= s.nGates; g += per) {
      const far = ground[g]! + middle * s.gateKm * flat[g]!;
      const x = rx + far * sin - mx;
      const y = ry + far * cos - my;
      if (!(Math.abs(x) <= HALF_KM && Math.abs(y) <= HALF_KM)) continue;
      const slope = s.elevation * DEG + far / KA;
      const z = height[g]! + middle * s.gateKm * Math.sin(slope) - frame.groundKm;
      if (z < 0 || z > TOP_KM) continue;
      let n = 0, sum = 0, squares = 0, power = 0;
      for (let k = g; k < g + per; k++) {
        const v = s.table[s.data[r * s.nGates + k]!]! / MS_TO_KT;
        if (Number.isNaN(v)) continue;
        const e = Math.round((s.firstGateKm + k * s.gateKm - echo.firstGateKm) / echo.gateKm);
        const dbz = e >= 0 && e < echo.nGates ? echo.table[echo.data[er * echo.nGates + e]!]! : NaN;
        if (!(dbz >= MIN_DBZ)) continue;
        n++;
        sum += v;
        squares += v * v;
        power += 10 ** (dbz / 10);
      }
      if (n < Math.max(1, per / 2)) continue;
      const mean = sum / n;
      const [rise, level] = [Math.sin(slope), Math.cos(slope)];
      const fall = fallSpeed(10 * Math.log10(power / n), z);
      const row = [x, y, z, level * sin, level * cos, rise, mean + rise * fall, TERMS.wind + TERMS.spread * Math.sqrt(Math.max(0, squares / n - mean * mean))];
      row.forEach((value, i) => lists[i]!.push(value));
    }
  }
}

/** How much of the ground (km²) within `reach` km of the grid's middle one tilt of a radar's reflectivity shows with `dbz` or more at least `up` km above it: the tilt with the most. */
export function echoAbove(ref: readonly Sweep[], frame: WindFrame, dbz: number, up: number, reach: number): number {
  let most = 0;
  for (const s of ref) {
    const { rx, ry, turn } = radarIn(frame, s);
    const { ground, height } = gatePlaces(s);
    let area = 0;
    for (let r = 0; r < s.nRadials; r++) {
      const a = (s.azStart[r]! + s.azWidth[r]! / 2 + turn) * DEG;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const seconds = (s.time - frame.at) / 1000 + (s.seconds?.[r] ?? 0);
      const [x, y] = [rx - (frame.motion.east * seconds) / 1000, ry - (frame.motion.north * seconds) / 1000];
      for (let g = 0; g < s.nGates; g++) {
        if (height[g]! - frame.groundKm < up || !(s.table[s.data[r * s.nGates + g]!]! >= dbz)) continue;
        if (Math.hypot(x + ground[g]! * sin, y + ground[g]! * cos) <= reach) area += s.gateKm * ground[g]! * s.azWidth[r]! * DEG;
      }
    }
    most = Math.max(most, area);
  }
  return most;
}

/** Two radars' measured winds as one list. */
export function together(a: Measured, b: Measured): Measured {
  const join = (p: Float64Array, q: Float64Array) => {
    const out = new Float64Array(p.length + q.length);
    out.set(p);
    out.set(q, p.length);
    return out;
  };
  return Object.fromEntries((Object.keys(a) as (keyof Measured)[]).map((k) => [k, join(a[k], b[k])])) as unknown as Measured;
}

/** The wind that's the same everywhere at a height and fits the measured ones best, m/s per level. */
export function meanProfile(m: Measured): { east: Float64Array; north: Float64Array } {
  const n = 2 * LEVELS;
  const rows = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let i = 0; i < m.x.length; i++) {
    const at = Math.min(LEVELS - 1.0001, m.z[i]! / RISE_KM);
    const k = Math.floor(at);
    const f = at - k;
    const weight = 1 / m.error[i]! ** 2;
    const where = [k, k + 1, LEVELS + k, LEVELS + k + 1];
    const part = [m.east[i]! * (1 - f), m.east[i]! * f, m.north[i]! * (1 - f), m.north[i]! * f];
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) rows[where[a]!]![where[b]!]! += weight * part[a]! * part[b]!;
      rows[where[a]!]![n]! += weight * part[a]! * m.along[i]!;
    }
  }
  // Heights with few winds go on from their neighbours, and the whole thing always has an answer.
  const bend = [1, -2, 1];
  for (const from of [0, LEVELS]) for (let k = 1; k < LEVELS - 1; k++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) rows[from + k + a - 1]![from + k + b - 1]! += 25 * bend[a]! * bend[b]!;
  for (let i = 0; i < n; i++) rows[i]![i]! += 1e-3;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const q = rows[j]![i]! / rows[i]![i]!;
      if (q) for (let k = i; k <= n; k++) rows[j]![k]! -= q * rows[i]![k]!;
    }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let y = rows[i]![n]!;
    for (let j = i + 1; j < n; j++) y -= rows[i]![j]! * x[j]!;
    x[i] = y / rows[i]![i]!;
  }
  return { east: x.slice(0, LEVELS), north: x.slice(LEVELS) };
}

/** A wind for every node: x goes fastest, then y, then z; m/s. */
export interface Wind {
  east: Float64Array;
  north: Float64Array;
  up: Float64Array;
}

/** The wind that fits all measured ones and keeps the air's mass. `flat`: without rising and sinking air. */
export function solveWind(m: Measured, flat = false): Wind & { steps: number } {
  const mean = meanProfile(m);
  const wind = new Float64Array(3 * NODES);
  const level = ACROSS * ACROSS;
  for (let k = 0; k < LEVELS; k++) {
    wind.fill(mean.east[k]!, k * level, (k + 1) * level);
    wind.fill(mean.north[k]!, NODES + k * level, NODES + (k + 1) * level);
  }
  const nodes = (km: Float64Array, step: number, from: number) => km.map((v) => (v + from) / step);
  // Which nodes have a measured wind beside them.
  const pull = new Float64Array(NODES).fill(1);
  const [x, y, z] = [nodes(m.x, STEP_KM, HALF_KM), nodes(m.y, STEP_KM, HALF_KM), nodes(m.z, RISE_KM, 0)];
  for (let i = 0; i < x.length; i++) {
    const at = [Math.min(ACROSS - 1.0001, Math.max(0, x[i]!)), Math.min(ACROSS - 1.0001, Math.max(0, y[i]!)), Math.min(LEVELS - 1.0001, Math.max(0, z[i]!))];
    const [a, b, c] = at.map(Math.floor) as [number, number, number];
    for (let q = 0; q < 8; q++) {
      const share = [q & 1, (q >> 1) & 1, q >> 2].reduce((s, far, d) => s * (far ? at[d]! - Math.floor(at[d]!) : 1 - at[d]! + Math.floor(at[d]!)), 1);
      if (share > 0.02) pull[a + (q & 1) + ACROSS * (b + ((q >> 1) & 1) + ACROSS * (c + (q >> 2)))] = TERMS.measuredPull;
    }
  }
  const density = Float64Array.from({ length: LEVELS }, (_, k) => Math.exp((-k * RISE_KM) / THIN_KM));
  const steps = program.run((stormy) => {
    const found = wind.slice();
    const n = stormy.solve(
      x, y, z, m.east, m.north, m.up, m.along, m.error.map((e) => 1 / (e * e)), ACROSS, LEVELS, density,
      1 / (4000 * STEP_KM * TERMS.mass), 1 / (4000 * RISE_KM * TERMS.mass),
      TERMS.smooth ** -2, TERMS.smoothUp ** -2, TERMS.smoothHeight ** -2,
      pull.map((p) => p / TERMS.mean ** 2), pull.map((p) => p / TERMS.meanUp ** 2), mean.east, mean.north,
      flat, ENOUGH, MOST_STEPS, found,
    );
    return { n, found };
  });
  return { east: steps.found.slice(0, NODES), north: steps.found.slice(NODES, 2 * NODES), up: steps.found.slice(2 * NODES), steps: steps.n };
}

/** Beams further apart than this (km) leave a hole between them. */
const HOLE_KM = 2.5;

/**
 * The nodes a radar saw: it measured winds within about a km across, both
 * above and below (at most HOLE_KM apart), or as near as half its beam's depth.
 */
export function seenBy(m: Measured, radarKm: number): Uint8Array {
  const columns = Array.from({ length: ACROSS * ACROSS }, () => [] as number[]);
  for (let i = 0; i < m.x.length; i++) {
    const [x, y] = [(m.x[i]! + HALF_KM) / STEP_KM, (m.y[i]! + HALF_KM) / STEP_KM];
    for (let b = Math.max(0, Math.round(y) - 1); b <= Math.min(ACROSS - 1, Math.round(y) + 1); b++)
      for (let a = Math.max(0, Math.round(x) - 1); a <= Math.min(ACROSS - 1, Math.round(x) + 1); a++) if (Math.hypot(x - a, y - b) * STEP_KM <= 1.1) columns[a + ACROSS * b]!.push(m.z[i]!);
  }
  const seen = new Uint8Array(NODES);
  const deep = Math.max(RISE_KM / 2, (radarKm * 0.95 * DEG) / 2);
  columns.forEach((heights, c) => {
    if (!heights.length) return;
    heights.sort((a, b) => a - b);
    let next = 0;
    for (let k = 0; k < LEVELS; k++) {
      const z = k * RISE_KM;
      while (next < heights.length && heights[next]! <= z) next++;
      const below = next ? z - heights[next - 1]! : Infinity;
      const above = next < heights.length ? heights[next]! - z : Infinity;
      if (below <= deep || above <= deep || below + above <= HOLE_KM) seen[c + ACROSS * ACROSS * k] = 1;
    }
  });
  return seen;
}

/** The nodes that both radars saw, at an angle that tells the wind across the ground. */
export function seenByBoth(a: { seen: Uint8Array; radar: LatLon }, b: { seen: Uint8Array; radar: LatLon }, center: LatLon): Uint8Array {
  const place = (r: LatLon) => {
    const [km, to] = [haversineKm(center, r), bearingDeg(center, r) * DEG];
    return [km * Math.sin(to), km * Math.cos(to)] as const;
  };
  const [p, q] = [place(a.radar), place(b.radar)];
  const flat = Math.sin(MIN_CROSSING_DEG * DEG);
  const good = Uint8Array.from({ length: ACROSS * ACROSS }, (_, c) => {
    const [x, y] = [(c % ACROSS) * STEP_KM - HALF_KM, Math.floor(c / ACROSS) * STEP_KM - HALF_KM];
    const [ax, ay, bx, by] = [p[0] - x, p[1] - y, q[0] - x, q[1] - y];
    return Math.abs(ax * by - ay * bx) >= flat * Math.hypot(ax, ay) * Math.hypot(bx, by) ? 1 : 0;
  });
  return a.seen.map((s, n) => s & b.seen[n]! & good[n % (ACROSS * ACROSS)]!);
}
