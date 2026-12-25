/**
 * Paints one picture of a layer: what it reads at every gate of the scan's
 * reflectivity, handed to its program a block of radials at a time.
 *
 * The other parts of the scan are looked up on the reflectivity's gates, as
 * the debris product does it. The scan before is looked up where the storm was
 * then: its motion times the time between the two taken back from each gate.
 * Without a known motion it's compared place by place.
 */
import type { CutParts } from "../nexrad/protocol";
import { alignTo, BLOCK, centres, sameGates, worth, type Grid } from "../nexrad/polar";
import { motionAlongBeam, type SrvMotion } from "../nexrad/srv";
import { azimuthIndex, R_EARTH_KM, slantRange, type Sweep } from "../nexrad/sweep";
import { groundRange, polarOf } from "../nexrad/sweep-read";
import { UNSURE } from "../../stormy/compiler/layer";
import type { ReadyLayer } from "./compile";
import { FIRST_RULE, isRead, LAYER_COLORS, NO_DATA, NO_DATA_RGBA, PER_RULE, readOf, stripeOver, type LayerPicture, type Note, type ReadName } from "./model";

export interface Around {
  /** The scan before this one, if there is one. */
  before?: CutParts | null;
  place?: { lat: number; lon: number } | null;
  motion?: SrvMotion | null;
}

/** A scan longer ago than this isn't "the one before" anymore: the radar was off, or files are missing. */
export const BEFORE_MIN = 30;
/** Gates a "no data" stripe is wide (2 km with the usual gates). */
const STRIPE = 3;
const DEG = Math.PI / 180;
const MS_PER_H = 3_600_000;
const KM_PER_NMI = 1.852;

/** Fills in one radial's readings, `out[from]` on. `r` is the radial, and `was` where its gates were in the scan before. */
type Row = (r: number, out: Float32Array, from: number) => void;

/** Where each gate of one radial was in the scan before: radial (-1: nowhere) and gate of its reflectivity. */
interface Was {
  radial: Int32Array;
  gate: Int32Array;
}

/** One part of a scan, asked for by the radials and gates of the scan's reflectivity. */
class Field {
  private readonly radial: Int32Array;
  private readonly gate: Int32Array;

  constructor(
    ref: Grid,
    private readonly grid: Grid,
    private readonly data: Uint8Array | Uint16Array | Float32Array,
    /** What each level is worth; null when `data` holds the values themselves. */
    private readonly lut: Float32Array | null,
  ) {
    const same = sameGates(grid, ref);
    const at = same ? null : alignTo(grid, ref);
    this.radial = at?.radial ?? Int32Array.from({ length: ref.nRadials }, (_, r) => r);
    this.gate = at?.gate ?? Int32Array.from({ length: ref.nGates }, (_, g) => g);
  }

  row(r: number, out: Float32Array, from: number) {
    const { data, lut, gate } = this;
    const q = this.radial[r]!;
    const o = q * this.grid.nGates;
    for (let g = 0; g < gate.length; g++) {
      const j = gate[g]!;
      out[from + g] = q < 0 || j < 0 ? NaN : lut ? lut[data[o + j]!]! : data[o + j]!;
    }
  }

  /** The same where the gates of another scan's radial were. */
  then(was: Was, out: Float32Array, from: number) {
    const { data, lut, radial, gate, grid } = this;
    for (let g = 0; g < was.radial.length; g++) {
      const r = was.radial[g]!;
      const q = r < 0 ? -1 : radial[r]!;
      const j = r < 0 ? -1 : gate[was.gate[g]!]!;
      out[from + g] = q < 0 || j < 0 ? NaN : lut ? lut[data[q * grid.nGates + j]!]! : data[q * grid.nGates + j]!;
    }
  }
}

const nothing = (n: number): Row => (_, out, from) => void out.fill(NaN, from, from + n);

/** The part of a scan that a reading comes from, on its reflectivity's gates; null when the scan doesn't have it. */
function fieldOf(cut: CutParts, name: ReadName, earlier: boolean): Field | null {
  const of = (s: Sweep | undefined) => (s ? new Field(cut.REF, s, s.data, worth(s)) : null);
  switch (name) {
    case "rain": {
      const lut = worth(cut.REF);
      // Where the scan before saw no echo at all, there was no rain: what's new there has grown from nothing.
      if (earlier) lut[0] = 0;
      return new Field(cut.REF, cut.REF, cut.REF.data, lut);
    }
    case "wind":
    case "storm_wind": return of(cut.VEL);
    case "rotation": return cut.VEL && cut.ROT ? new Field(cut.REF, cut.VEL, cut.ROT, null) : null;
    case "correlation": return of(cut.RHO);
    case "zdr": return of(cut.ZDR);
    default: return null;
  }
}

/** Where each radial's gates were `hours` ago, on the grid of the scan of then. */
function whereBefore(now: Sweep, then: Sweep, motion: SrvMotion | null, hours: number): (r: number) => Was {
  const G = now.nGates;
  const was: Was = { radial: new Int32Array(G), gate: new Int32Array(G) };
  if (!motion) {
    const same = sameGates(then, now) ? null : alignTo(then, now);
    return (r) => {
      const q = same ? same.radial[r]! : r;
      for (let g = 0; g < G; g++) {
        const j = same ? same.gate[g]! : g;
        was.radial[g] = j < 0 ? -1 : q;
        was.gate[g] = j;
      }
      return was;
    };
  }
  const km = motion.speedKt * KM_PER_NMI * hours;
  const [east, north] = [km * Math.sin(motion.towardDeg * DEG), km * Math.cos(motion.towardDeg * DEG)];
  const along = Float64Array.from({ length: G }, (_, g) => groundRange(now.firstGateKm + g * now.gateKm, now.elevation));
  const lut = azimuthIndex(then);
  // The gate for each 30 m along the ground.
  const FINE = 32;
  const gates = Int32Array.from({ length: Math.ceil((along[G - 1]! + km + 1) * FINE) }, (_, i) => {
    const g = Math.round((slantRange((i + 0.5) / FINE, then.elevation) - then.firstGateKm) / then.gateKm);
    return g >= 0 && g < then.nGates ? g : -1;
  });
  const az = centres(now);
  return (r) => {
    const [sin, cos] = [Math.sin(az[r]! * DEG), Math.cos(az[r]! * DEG)];
    for (let g = 0; g < G; g++) {
      const x = along[g]! * sin - east;
      const y = along[g]! * cos - north;
      const j = gates[(Math.sqrt(x * x + y * y) * FINE) | 0]!;
      const a = Math.atan2(x, y) / DEG;
      was.radial[g] = j < 0 ? -1 : lut[Math.floor((a < 0 ? a + 360 : a) * 10) % 3600]!;
      was.gate[g] = j;
    }
    return was;
  };
}

/** How each reading of the layer is filled in, and what's missing for the whole picture. */
function rowsOf(reads: readonly string[], cut: CutParts, { before, place, motion }: Around, notes: Set<Note>): { rows: Row[]; next: (r: number) => void } {
  const ref = cut.REF;
  const G = ref.nGates;
  const az = centres(ref);
  const along = () => Float32Array.from({ length: G }, (_, g) => groundRange(ref.firstGateKm + g * ref.gateKm, ref.elevation));

  // The scan before, when it's recent enough.
  const wantsBefore = reads.some((n) => n.endsWith("_before"));
  const hours = before ? (ref.time - before.REF.time) / MS_PER_H : 0;
  const then = wantsBefore && before && hours > 0 && hours * 60 <= BEFORE_MIN ? before : null;
  if (wantsBefore && !then) notes.add(before && hours > 0 ? "old-before" : "no-before");
  if (then && !motion) notes.add("same-spot");
  const find = then && whereBefore(ref, then.REF, motion ?? null, hours);
  let was: Was | null = null;

  const part = (from: CutParts, name: ReadName, earlier: boolean): Field | null => {
    const f = fieldOf(from, name, earlier);
    if (!f && !earlier) notes.add(name === "correlation" || name === "zdr" ? "no-dual-pol" : "no-wind");
    return f;
  };
  const row = (full: string): Row => {
    const earlier = full.endsWith("_before");
    const name = full.replace(/_before$/, "");
    if (!isRead(name)) return nothing(G);
    if (readOf(name).motion && !motion) {
      notes.add("no-motion");
      return nothing(G);
    }
    if (name === "from_radar") {
      const km = along();
      return (_, out, from) => out.set(km, from);
    }
    if (name === "from_place") {
      if (!place) {
        notes.add("no-place");
        return nothing(G);
      }
      // The sides of a triangle on the globe: the radar, the place and the gate.
      const { km, az: toward } = polarOf(ref, place.lat, place.lon);
      const [c, s] = [Math.cos(km / R_EARTH_KM), Math.sin(km / R_EARTH_KM)];
      const cs = Float64Array.from(along(), (d) => Math.cos(d / R_EARTH_KM) * c);
      const ss = Float64Array.from(along(), (d) => Math.sin(d / R_EARTH_KM) * s);
      return (r, out, from) => {
        const turn = Math.cos((az[r]! - toward) * DEG);
        for (let g = 0; g < G; g++) out[from + g] = R_EARTH_KM * Math.acos(Math.min(1, cs[g]! + ss[g]! * turn));
      };
    }
    if (earlier && !then) return nothing(G);
    const f = part(earlier ? then! : cut, name, earlier);
    if (!f) return nothing(G);
    const plain: Row = earlier ? (_, out, from) => f.then(was!, out, from) : (r, out, from) => f.row(r, out, from);
    if (name !== "storm_wind") return plain;
    // The storm's own motion taken out, along the beam that measured it.
    const beams = Float64Array.from(earlier ? centres(then!.REF) : az, (a) => motionAlongBeam(motion!, a));
    return (r, out, from) => {
      plain(r, out, from);
      for (let g = 0; g < G; g++) out[from + g]! -= beams[earlier ? Math.max(0, was!.radial[g]!) : r]!;
    };
  };
  const rows = reads.map(row);
  return { rows, next: (r) => void (find && (was = find(r))) };
}

/** Level → color of a layer's pictures. */
export function pictureColors(layer: ReadyLayer["info"]): Uint8Array {
  const colors = new Uint8Array((FIRST_RULE + PER_RULE * layer.rules.length) * 4);
  colors.set(NO_DATA_RGBA, NO_DATA * 4);
  layer.rules.forEach((r, i) => {
    if (r.color === "none") return;
    const n = parseInt(LAYER_COLORS[r.color].slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255];
    colors.set([...rgb, 255, ...stripeOver(rgb), 255, ...rgb, 255], (FIRST_RULE + PER_RULE * i) * 4);
  });
  return colors;
}

/** One picture. Throws the program's own message when it was stopped (`TOO_LONG` in the compiler's layer.ts). */
export function paintLayer({ info, program }: ReadyLayer, cut: CutParts, around: Around = {}): LayerPicture {
  const start = performance.now();
  const { REF: ref } = cut;
  const [R, G] = [ref.nRadials, ref.nGates];
  const notes = new Set<Note>();
  const { rows, next } = rowsOf(info.reads, cut, around, notes);
  const levels = new Uint8Array(R * G);
  const counts = new Array<number>(FIRST_RULE + PER_RULE * info.rules.length).fill(0);
  // What the program writes → the first of its levels; `striped` ones have another right behind it.
  const [first, striped] = [new Uint8Array(256), new Uint8Array(256)];
  first[1] = NO_DATA;
  striped[1] = 1;
  info.rules.forEach((_, i) => {
    first[2 + i] = FIRST_RULE + PER_RULE * i;
    first[(2 + i) | UNSURE] = FIRST_RULE + PER_RULE * i + 1;
    striped[(2 + i) | UNSURE] = 1;
  });

  const few = Math.max(1, Math.min(R, Math.floor(BLOCK / G)));
  const inputs = rows.map(() => new Float32Array(few * G));
  const quiet = new Uint8Array(few * G);
  const out = new Uint8Array(few * G);
  program.run((stormy) => {
    counts.fill(0);
    for (let r0 = 0; r0 < R; r0 += few) {
      const n = Math.min(few, R - r0);
      for (let k = 0; k < n; k++) {
        const r = r0 + k;
        next(r);
        rows.forEach((row, i) => row(r, inputs[i]!, k * G));
        // Below what the radar can see there's nothing, and nothing missing either.
        for (let g = 0, i = r * G, o = k * G; g < G; g++) quiet[o + g] = ref.data[i + g] === 0 ? 1 : 0;
      }
      const end = n * G;
      stormy.paint(...inputs.map((a) => a.subarray(0, end)), quiet.subarray(0, end), out.subarray(0, end));
      for (let k = 0, i = 0; k < n; k++)
        for (let g = 0; g < G; g++, i++) {
          const code = out[i]!;
          const level = first[code]! + (((g + 4 * (r0 + k)) >> STRIPE) & striped[code]!);
          levels[r0 * G + i] = level;
          counts[level]!++;
        }
    }
  }, "wasm");

  return {
    sweep: {
      ...{ lat: ref.lat, lon: ref.lon, heightM: ref.heightM, time: ref.time, elevation: ref.elevation, nRadials: R, nGates: G, firstGateKm: ref.firstGateKm, gateKm: ref.gateKm },
      azStart: ref.azStart.slice(),
      azWidth: ref.azWidth.slice(),
      data: levels,
      // A level says which rule, not how much of anything.
      table: Float32Array.from(counts, (_, l) => (l < FIRST_RULE ? NaN : Math.floor((l - FIRST_RULE) / PER_RULE))),
      special: [],
    },
    colors: pictureColors(info),
    gates: info.rules.map((_, i) => counts.slice(FIRST_RULE + PER_RULE * i, FIRST_RULE + PER_RULE * (i + 1)).reduce((a, n) => a + n, 0)),
    untold: counts.reduce((a, n, l) => a + (l && (l < FIRST_RULE || (l - FIRST_RULE) % PER_RULE) ? n : 0), 0),
    notes: [...notes],
    ms: performance.now() - start,
  };
}
