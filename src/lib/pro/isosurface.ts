/**
 * Shaded surfaces for the 3D volume view (components/pro/volume-panel): the
 * polar volume resampled onto a regular grid in the view's local frame (km,
 * x east, y north, z above sea level, as lib/pro/volume3d), then a closed
 * shell at each chosen value by marching cubes, with smooth normals from the
 * field's gradient.
 *
 * Between tilts values are blended by height (gaps over MAX_FILL_KM stay
 * open, as the points view does); each tilt also covers half its beam's depth
 * above and below. The grid's outer nodes are kept empty so every shell
 * closes, at the box's walls too.
 *
 * The math is in Stormy (../stormy/kernels/surfaces.stormy). Pure; runs in
 * isosurface.worker.ts.
 */
import type { LatLon } from "../geo";
import { surfaces } from "../stormy/kernels/surfaces";
import type { Held } from "../stormy/runtime";
import { azimuthIndex, type Sweep } from "./nexrad/sweep";
import { scaleColor, type ValueScale } from "./scales";
import { focusFromRadar, type VolumeOptions, type VolumePoints } from "./volume3d";

export const MS_TO_KT = 1.943844;

/** A regular grid of values; node (i, j, k) is at x0 + i·step, y0 + j·step, z0 + k·dz. */
export interface Grid {
  nx: number;
  ny: number;
  nz: number;
  x0: number;
  y0: number;
  z0: number;
  step: number;
  dz: number;
  /** x fastest, then y, then z. */
  values: Float32Array;
}

/** The box the surfaces are built in around the spot. */
export interface SurfaceBox {
  /** Half its width (km). */
  half: number;
  /** Node spacing across and up (km). */
  step: number;
  dz: number;
  /** Top (km above sea level). */
  top: number;
}

/** The box isn't wider than this (km): about 120 nodes across at most. */
export const MAX_BOX_KM = 120;
export const BOX_TOP_KM = 18;

/** The surfaces' box for the view's radius: as wide as the view up to MAX_BOX_KM, every 0.5 km up to 60 km wide, every 1 km past that. */
export function surfaceBox(radiusKm: number): SurfaceBox {
  const width = Math.min(2 * radiusKm, MAX_BOX_KM);
  return { half: width / 2, step: width <= 60 ? 0.5 : 1, dz: 0.5, top: BOX_TOP_KM };
}

export interface GridOptions extends SurfaceBox {
  focus: LatLon;
  /** The value where there's no data, which shells close against. */
  missing: number;
  /** Values below `missing` count as it (reflectivity: weaker echo is as good as none). */
  clamp?: boolean;
  /** Blend each node 1-2-1 with its neighbours across, to take the edge off gate-sized steps. */
  smooth?: boolean;
}

type Job = Parameters<Parameters<typeof surfaces.run>[0]>[0];

/** The grid's size and place, before anything is in it. */
function emptyGrid(sweeps: readonly Sweep[], o: GridOptions): Omit<Grid, "values"> {
  const n = Math.round((2 * o.half) / o.step) + 1;
  const z0 = (sweeps[0]?.heightM ?? 0) / 1000;
  return { nx: n, ny: n, nz: Math.max(3, Math.floor((o.top - z0) / o.dz) + 1), x0: -o.half, y0: -o.half, z0, step: o.step, dz: o.dz };
}

/** The arrays the tilts of a volume go through on their way to the grid; velocity's use the same ones after reflectivity's. */
interface Columns {
  /** Where the box's middle is from the radar (km): what the next ones were made for. */
  east: number;
  north: number;
  around: Held<Float64Array>;
  bend: Held<Float64Array>;
  flat: Held<Float64Array>;
  bin: Held<Int32Array>;
  /** The tenths of a degree with a column in them. */
  bins: number[];
  value: Held<Float32Array>;
}

function columnsOf(stormy: Job, { nx, ny }: Omit<Grid, "values">, tilts: number): Columns {
  const f64 = () => stormy.hold(new Float64Array(nx * ny));
  return { east: NaN, north: NaN, around: f64(), bend: f64(), flat: f64(), bin: stormy.hold(new Int32Array(nx * ny)), bins: [], value: stormy.hold(new Float32Array(nx * ny * tilts)) };
}

/** The volume's tilts on the grid, inside a Stormy job (kernels/surfaces.stormy). `values` is held, with nothing in it. */
function fillGrid(stormy: Job, sweeps: readonly Sweep[], o: GridOptions, g: Omit<Grid, "values">, values: Held<Float32Array>, c: Columns) {
  if (!sweeps.length) return;
  const lowest = stormy.hold(new Int32Array(g.nx * g.ny).fill(-1));
  const highest = stormy.hold(new Int32Array(g.nx * g.ny).fill(-1));
  let everywhere = true;
  // One radar for all of a volume's tilts.
  const { x: east, y: north } = focusFromRadar(sweeps[0]!, o.focus);
  if (c.east !== east || c.north !== north) {
    stormy.columns(g.nx, o.half, o.step, east, north, c.around, c.bend, c.flat, c.bin);
    stormy.read(c.bin);
    const seen = new Uint8Array(3600);
    for (const b of c.bin.array) seen[b] = 1;
    [c.east, c.north, c.bins] = [east, north, [...seen.keys()].filter((b) => seen[b])];
  }
  sweeps.forEach((s, t) => {
    // Only the radials that point at the box are copied over.
    const azimuths = azimuthIndex(s);
    let from = s.nRadials;
    let till = 0;
    for (const b of c.bins) {
      const r = azimuths[b]!;
      if (r < 0) continue;
      if (r < from) from = r;
      if (r >= till) till = r + 1;
    }
    if (from > till) from = till;
    for (const b of c.bins) if (azimuths[b]! >= 0) azimuths[b] = azimuths[b]! - from;
    const size = s.data.BYTES_PER_ELEMENT;
    const bytes = new Uint8Array(s.data.buffer, s.data.byteOffset + from * s.nGates * size, (till - from) * s.nGates * size);
    if (!stormy.tilt(bytes, size > 1, s.nGates, azimuths, s.table, s.firstGateKm, s.gateKm, s.elevation, o.missing, !!o.clamp, g.nx, t, c.around, c.bend, c.flat, c.bin, c.value, lowest, highest)) everywhere = false;
  });
  const elevations = Float64Array.from(sweeps, (s) => s.elevation);
  const antennas = Float64Array.from(sweeps, (s) => s.heightM / 1000);
  stormy.stack(g.nx, g.ny, g.nz, elevations, antennas, everywhere, c.around, c.bend, c.value, lowest, highest, g.z0, g.dz, o.missing, !!o.smooth, values);
}

/** The volume (sweeps lowest tilt first, as decoded) on a grid around the spot. */
export function resample(sweeps: readonly Sweep[], o: GridOptions): Grid {
  const g = emptyGrid(sweeps, o);
  return surfaces.run((stormy) => {
    const values = stormy.hold(new Float32Array(g.nx * g.ny * g.nz).fill(o.missing));
    fillGrid(stormy, sweeps, o, g, values, columnsOf(stormy, g, sweeps.length));
    stormy.read(values);
    return { ...g, values: values.array };
  });
}

/** The highest point (km above sea level) where the grid reaches `min`, between nodes, or null. */
export function gridTop(g: Grid, min: number): number | null {
  const top = surfaces.run((stormy) => stormy.peak(g.nx, g.ny, g.nz, g.values, min, g.z0, g.dz));
  return Number.isNaN(top) ? null : top;
}

// ── Marching cubes ──────────────────────────────────────────────────────────

/**
 * A cell's corner c sits at (c & 1, c >> 1 & 1, c >> 2 & 1). Edge e joins
 * corner EDGES[e][0] and the next one along axis EDGES[e][1].
 */
export const EDGES: [number, number][] = [];
for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) if (!(c & (1 << axis))) EDGES.push([c, axis]);
const edgeBetween = (a: number, b: number) => EDGES.findIndex(([c, axis]) => c === Math.min(a, b) && 1 << axis === (a ^ b));

/**
 * The triangles (as edge numbers, three a triangle) for each of the 256 ways
 * a cell's corners can be in or out, worked out here rather than typed in:
 * on each face the crossed edges are joined in pairs (where a face has two
 * corners in, diagonally, each in corner is cut off on its own; neighbouring
 * cells see the same face the same way, so the shells have no holes), the
 * pairs chain into loops round the cell, and each loop is fanned into
 * triangles wound to face out, towards lower values.
 */
export const TABLE = (() => {
  const corner = (c: number) => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
  const faces: number[][] = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [0, 1]) {
      const [u, w] = [0, 1, 2].filter((a) => a !== axis).map((a) => 1 << a);
      const base = side << axis;
      faces.push([base, base | u!, base | u! | w!, base | w!]);
    }
  const start = new Uint16Array(257);
  const edges: number[] = [];
  for (let mask = 0; mask < 256; mask++) {
    start[mask] = edges.length;
    const inside = (c: number) => (mask >> c) & 1;
    const links = new Map<number, number[]>();
    const link = (a: number, b: number) => {
      links.set(a, [...(links.get(a) ?? []), b]);
      links.set(b, [...(links.get(b) ?? []), a]);
    };
    for (const f of faces) {
      const crossed = [0, 1, 2, 3].filter((k) => inside(f[k]!) !== inside(f[(k + 1) % 4]!)).map((k) => edgeBetween(f[k]!, f[(k + 1) % 4]!));
      if (crossed.length === 2) link(crossed[0]!, crossed[1]!);
      else if (crossed.length === 4)
        for (let k = 0; k < 4; k++) if (inside(f[k]!)) link(edgeBetween(f[(k + 3) % 4]!, f[k]!), edgeBetween(f[k]!, f[(k + 1) % 4]!));
    }
    const seen = new Set<number>();
    for (const first of links.keys()) {
      if (seen.has(first)) continue;
      const loop: number[] = [];
      let prev = -1;
      let at = first;
      do {
        loop.push(at);
        seen.add(at);
        const [p, q] = links.get(at)!;
        const next = p !== prev ? p! : q!;
        prev = at;
        at = next;
      } while (at !== first);
      // Newell's normal of the loop through the edges' midpoints, against the way from in to out.
      const mid = loop.map((e) => {
        const [c, axis] = EDGES[e]!;
        const p = corner(c);
        p[axis] = p[axis]! + 0.5;
        return p;
      });
      const n: [number, number, number] = [0, 0, 0];
      mid.forEach((p, i) => {
        const q = mid[(i + 1) % mid.length]!;
        n[0] += (p[1]! - q[1]!) * (p[2]! + q[2]!);
        n[1] += (p[2]! - q[2]!) * (p[0]! + q[0]!);
        n[2] += (p[0]! - q[0]!) * (p[1]! + q[1]!);
      });
      let out = 0;
      for (const e of loop) {
        const [c, axis] = EDGES[e]!;
        // Along the edge's axis from its in corner to its out one.
        out += n[axis]! * (inside(c) ? 1 : -1);
      }
      if (out < 0) loop.reverse();
      for (let i = 1; i < loop.length - 1; i++) edges.push(loop[0]!, loop[i]!, loop[i + 1]!);
    }
  }
  start[256] = edges.length;
  return { start, edges: Uint8Array.from(edges) };
})();

export interface Mesh {
  /** x, y, z (km) per vertex. */
  positions: Float32Array;
  /** Unit normals per vertex, facing out of the shell (towards lower values). */
  normals: Float32Array;
  /** Three vertices a triangle, wound anticlockwise seen from outside. */
  indices: Uint32Array;
  /** The highest vertex (km above sea level), or null for an empty shell. */
  top: number | null;
}

/** What every shell on a grid needs besides its value. */
const readyFor = (stormy: Job, g: Omit<Grid, "values">, values: Held<Float32Array>) => ({
  g,
  values,
  start: stormy.hold(TABLE.start),
  edges: stormy.hold(TABLE.edges),
  inside: stormy.hold(new Uint8Array(g.nx * g.ny * g.nz)),
  rows: stormy.hold(new Int32Array(g.ny * g.nz)),
});

/** A shell inside a Stormy job: counted first, so its arrays are made once and just big enough. `again`: after a lower one on the same grid. */
function shellOf(stormy: Job, w: ReturnType<typeof readyFor>, iso: number, sign: 1 | -1, again = false): Mesh {
  const { nx, ny, nz, x0, y0, z0, step, dz } = w.g;
  const [vertices, triangles] = stormy.mark(nx, ny, nz, w.values, iso, sign, again, w.start, w.inside, w.rows);
  const positions = new Float32Array(3 * vertices);
  const normals = new Float32Array(3 * vertices);
  const indices = new Uint32Array(3 * triangles);
  const top = vertices ? stormy.shell(nx, ny, nz, w.values, iso, sign, x0, y0, z0, step, dz, w.start, w.edges, w.inside, w.rows, positions, normals, indices) : null;
  return { positions, normals, indices, top };
}

/**
 * The shell where the grid crosses `iso`, enclosing values at or above it
 * (with `sign` −1, at or below −iso: inbound velocity, say).
 */
export function marchingCubes(g: Grid, iso: number, sign: 1 | -1 = 1): Mesh {
  return surfaces.run((stormy) => shellOf(stormy, readyFor(stormy, g, stormy.hold(g.values)), iso, sign));
}

// ── Colours ─────────────────────────────────────────────────────────────────

export type Rgb = [number, number, number];

/** A reflectivity shell's colour (0–1): the palette's at its threshold. */
export function shellColor(scale: ValueScale & { clearBelow?: boolean }, dbz: number): Rgb {
  const c = scaleColor(scale, dbz) ?? [160, 160, 160];
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

/** Velocity shells: towards the radar green, away red, as velocity is drawn. */
export const INBOUND: Rgb = [0.12, 0.86, 0.32];
export const OUTBOUND: Rgb = [0.96, 0.18, 0.2];

// ── All of it at once (the worker's job) ────────────────────────────────────

export interface SurfaceRequest {
  focus: LatLon;
  radiusKm: number;
  /** Reflectivity shells (dBZ). */
  levels: number[];
  /** Velocity shells at ± this (m/s), or null for none. */
  velocityMs: number | null;
}

export interface SurfaceSet {
  box: SurfaceBox;
  /** The request's levels, and a shell for each. */
  levels: number[];
  ref: Mesh[];
  vel: { inbound: Mesh; outbound: Mesh } | null;
  /** The top of the 50 dBZ core (km above sea level), or null. */
  top50: number | null;
  /** How long the build took (ms). */
  ms: number;
}

/** Grid the reflectivity volume (and the velocity one, if asked) and build every shell. */
export function buildSurfaces(ref: readonly Sweep[], vel: readonly Sweep[] | null, req: SurfaceRequest): SurfaceSet {
  const t0 = performance.now();
  const box = surfaceBox(req.radiusKm);
  const forRef: GridOptions = { ...box, focus: req.focus, missing: 0, clamp: true, smooth: true };
  const forVel: GridOptions = { ...box, focus: req.focus, missing: 0, smooth: true };
  const made = surfaces.run((stormy) => {
    const grid = (sweeps: readonly Sweep[], o: GridOptions, c: Columns) => {
      const g = emptyGrid(sweeps, o);
      const values = stormy.hold(new Float32Array(g.nx * g.ny * g.nz));
      fillGrid(stormy, sweeps, o, g, values, c);
      return readyFor(stormy, g, values);
    };
    const winds = vel && req.velocityMs != null ? vel : null;
    const columns = columnsOf(stormy, emptyGrid(ref, forRef), Math.max(ref.length, winds?.length ?? 0));
    const echo = grid(ref, forRef, columns);
    const { nx, ny, nz, z0, dz } = echo.g;
    const top = stormy.peak(nx, ny, nz, echo.values, 50, z0, dz);
    const meshes: Mesh[] = [];
    // From the lowest up, so that each one only looks where the one before had echo.
    const order = req.levels.map((_, i) => i).sort((a, b) => req.levels[a]! - req.levels[b]!);
    order.forEach((i, n) => (meshes[i] = shellOf(stormy, echo, req.levels[i]!, 1, n > 0)));
    let v: SurfaceSet["vel"] = null;
    if (winds) {
      // The decoded table is in knots.
      const kt = req.velocityMs! * MS_TO_KT;
      const wind = grid(winds, forVel, columns);
      v = { inbound: shellOf(stormy, wind, kt, -1), outbound: shellOf(stormy, wind, kt, 1) };
    }
    return { ref: meshes, vel: v, top50: Number.isNaN(top) ? null : top };
  });
  return { box, levels: [...req.levels], ...made, ms: performance.now() - t0 };
}

/** The meshes' buffers, to hand over from the worker without copying. */
export function surfaceBuffers(s: SurfaceSet): ArrayBuffer[] {
  const meshes = [...s.ref, ...(s.vel ? [s.vel.inbound, s.vel.outbound] : [])];
  return meshes.flatMap((m) => [m.positions.buffer, m.normals.buffer, m.indices.buffer] as ArrayBuffer[]);
}

// ── Worker messages ─────────────────────────────────────────────────────────

export type SurfaceMessage = {
  id: number;
  /** The volumes the worker should keep from now on (it keeps a few, by key). */
  volumes: { key: string; sweeps: Sweep[] }[];
  ref: string;
  vel: string | null;
  /** What to make of them: the shells, or every gate as a point. */
  job: { surfaces: SurfaceRequest } | { points: VolumeOptions };
};

export type SurfaceReply = { id: number; ok: true; made: SurfaceSet | VolumePoints } | { id: number; ok: false; error: string; missing?: boolean };
