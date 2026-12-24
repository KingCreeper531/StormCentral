/**
 * What the outlook's formula looks at, for every 18 km square: the HRRR's storms and air over the next hours, storms the
 * radar sees now, and how common reports are there at this time of year and day. The same numbers as
 * research/auto-discussions/features.py, whose rules and scores these are: a change here needs a new test there.
 */
import { COLS, ROWS, CELL_KM } from "./grid";

export type Layer = Float32Array;
/** By name and hour of the run ("mlcape_2"), and "mesh" and "seen" from the radar. */
export type Layers = ReadonlyMap<string, Layer>;

export const STORM_HOURS = [3, 4, 5, 6, 7] as const;
export const AIR_HOURS = [2, 5] as const;
const SIZE = COLS * ROWS;

const make = (f: (i: number) => number): Layer => {
  const out = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) out[i] = f(i);
  return out;
};

/** Gaussian smoothing with the edge mirrored, as SciPy does it. */
export function gauss(v: Layer, sigma: number): Layer {
  const radius = Math.floor(4 * sigma + 0.5);
  const weights = Float64Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp((-0.5 * (i - radius) ** 2) / sigma ** 2));
  const total = weights.reduce((a, b) => a + b);
  const pass = (from: Layer, lines: number, length: number, nextLine: number, step: number) => {
    const to = new Float32Array(SIZE);
    const padded = new Float64Array(length + 2 * radius);
    for (let l = 0; l < lines; l++) {
      for (let i = -radius; i < length + radius; i++) {
        let j = i;
        while (j < 0 || j >= length) j = j < 0 ? -1 - j : 2 * length - 1 - j;
        padded[i + radius] = from[l * nextLine + j * step]!;
      }
      for (let i = 0; i < length; i++) {
        let sum = 0;
        for (let k = 0; k <= 2 * radius; k++) sum += padded[i + k]! * weights[k]!;
        to[l * nextLine + i * step] = sum / total;
      }
    }
    return to;
  };
  return pass(pass(v, COLS, ROWS, 1, COLS), ROWS, COLS, COLS, 1);
}

/** The highest value within two squares. */
export function top(v: Layer): Layer {
  const near: [number, number][] = [];
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.hypot(x, y) <= 2.2) near.push([x, y]);
  return make((i) => {
    const c = i % COLS;
    const r = (i - c) / COLS;
    let best = -Infinity;
    for (const [x, y] of near) if (c + x >= 0 && c + x < COLS && r + y >= 0 && r + y < ROWS) best = Math.max(best, v[i + y * COLS + x]!);
    return best;
  });
}

/** Between four squares; 0 off the grid. */
function sample(v: ArrayLike<number>, cols: number, rows: number, c: number, r: number): number {
  if (c < 0 || r < 0 || c > cols - 1 || r > rows - 1) return 0;
  const c0 = Math.min(Math.floor(c), cols - 2);
  const r0 = Math.min(Math.floor(r), rows - 2);
  const x = c - c0;
  const y = r - r0;
  const at = r0 * cols + c0;
  return (v[at]! * (1 - x) + v[at + 1]! * x) * (1 - y) + (v[at + cols]! * (1 - x) + v[at + cols + 1]! * x) * y;
}

const root = (v: Layer) => make((i) => Math.sqrt(Math.max(0, v[i]!)));
const over = (v: Layer, limit: number) => make((i) => (v[i]! >= limit ? 1 : 0));
const clean = (v: Layer | undefined, name: string) => {
  if (!v) throw new Error(`The outlook lacks ${name}`);
  return make((i) => (Number.isNaN(v[i]!) ? 0 : v[i]!));
};

const STORM = ["uh25", "uh02", "ref", "up", "wind", "hail", "hailLow", "ltng"] as const;
/** Peaked numbers, whose root is smoothed: else a few squares would rule the rest. */
const ROOT: ReadonlySet<string> = new Set(["uh25", "uh02", "hail", "hailLow", "ltng", "up"]);
const AIR = ["mlcape", "mlcin", "mucape", "sbcape", "sbcin", "cape3", "srh3", "srh1", "esrh", "t2", "td2", "pwat"] as const;

/** How common reports are: 8 times of day (from 12 UTC) by 37 ten-day steps by 44 x 75 points, one byte each. */
export const CLIMATE_SIZE = 8 * 37 * 44 * 75;

export function climateAt(table: Uint8Array, run: Date): Layer {
  const slot = Math.round(((run.getUTCHours() + 12) % 24) / 3) % 8;
  const day = Math.floor((Date.UTC(run.getUTCFullYear(), run.getUTCMonth(), run.getUTCDate()) - Date.UTC(run.getUTCFullYear(), 0, 1)) / 86_400_000);
  const from = (slot * 37 + Math.min(36, Math.floor(day / 10))) * 44 * 75;
  const chance = Float64Array.from(table.subarray(from, from + 44 * 75), (b) => Math.exp(b / 12) * 0.1 - 0.1);
  return make((i) => {
    const c = i % COLS;
    return sample(chance, 75, 44, Math.min(74, Math.max(0, (c - 2) / 4)), Math.min(43, Math.max(0, ((i - c) / COLS - 2) / 4)));
  });
}

/** Every field of the formula by its name. */
export function fieldsOf(layers: Layers, climate: Layer): Map<string, Layer> {
  const get = (name: string) => clean(layers.get(name), name);
  const o = new Map<string, Layer>();
  for (const n of STORM) {
    const hours = STORM_HOURS.map((h) => get(`${n}_${h}`));
    const most = make((i) => Math.max(...hours.map((h) => h[i]!), n === "ref" ? 0 : -Infinity));
    const even = ROOT.has(n) ? root(most) : most;
    o.set(`${n}_max2`, top(most)).set(`${n}_s2`, gauss(even, 2)).set(`${n}_s5`, gauss(even, 5));
    if (n === "uh25") {
      o.set("uh_max0", most);
      for (const limit of [25, 75]) o.set(`uh${limit}_s4`, gauss(over(most, limit), 4)).set(`uh${limit}_s7`, gauss(over(most, limit), 7));
    }
    if (n === "ref") {
      const near = hours.map(top);
      for (const limit of [40, 50]) o.set(`ref${limit}_hours`, make((i) => near.reduce((k, h) => k + (h[i]! >= limit ? 1 : 0), 0)));
    }
  }
  const mean = (a: Layer, b: Layer) => make((i) => (a[i]! + b[i]!) / 2);
  for (const n of AIR) {
    const a = get(`${n}_2`);
    const b = get(`${n}_5`);
    o.set(n, gauss(mean(a, b), 1));
    if (n === "mlcape" || n === "mucape" || n === "td2") o.set(`${n}_change`, gauss(make((i) => b[i]! - a[i]!), 1));
    if (n === "mlcape" || n === "mucape") o.set(`${n}_s5`, gauss(mean(a, b), 5));
  }
  const [shear2, shear5] = AIR_HOURS.map((h) => {
    const u = get(`su_${h}`);
    const v = get(`sv_${h}`);
    return make((i) => Math.hypot(u[i]!, v[i]!));
  }) as [Layer, Layer];
  o.set("shear", gauss(mean(shear2, shear5), 1));
  const [t2, td2, t2b, td2b] = [get("t2_2"), get("td2_2"), get("t2_5"), get("td2_5")];
  o.set("lcl", gauss(make((i) => Math.max(0, (125 * (t2[i]! - td2[i]! + t2b[i]! - td2b[i]!)) / 2)), 1));
  const t700 = mean(get("t700_2"), get("t700_5"));
  const t500 = mean(get("t500_2"), get("t500_5"));
  o.set("lapse", gauss(make((i) => (t700[i]! - t500[i]!) / (((29.27 * (t700[i]! + t500[i]!)) / 2) * Math.log(7 / 5) / 1000)), 1)).set("t500", gauss(t500, 1));

  // The supercell and significant tornado parameters (fixed layers), the higher of the two hours.
  const clip = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const parameters = AIR_HOURS.map((h, k) => {
    const shear = k ? shear5 : shear2;
    const [mu, sb, cin, h1, h3, t, td] = ["mucape", "sbcape", "sbcin", "srh1", "srh3", "t2", "td2"].map((n) => get(`${n}_${h}`)) as [Layer, Layer, Layer, Layer, Layer, Layer, Layer];
    return {
      scp: make((i) => (((mu[i]! / 1000) * Math.max(0, h3[i]!)) / 50) * (shear[i]! < 10 ? 0 : clip(shear[i]! / 20, 0, 1))),
      stp: make(
        (i) =>
          (sb[i]! / 1500) * clip((2000 - Math.max(0, 125 * (t[i]! - td[i]!))) / 1000, 0, 1) * (Math.max(0, h1[i]!) / 150) * (shear[i]! < 12.5 ? 0 : clip(shear[i]! / 20, 0, 1.5)) * clip((200 + cin[i]!) / 150, 0, 1),
      ),
    };
  });
  for (const n of ["scp", "stp"] as const) o.set(n, make((i) => Math.max(parameters[0]![n][i]!, parameters[1]![n][i]!)));

  // Storms on radar now, and where the model's storm motion carries them in 1 to 5 hours.
  const [seen, mesh] = ["seen", "mesh"].map((n) => {
    const v = get(n);
    return make((i) => Math.max(0, v[i]!));
  }) as [Layer, Layer];
  const strong = over(seen, 50);
  const seen2 = gauss(strong, 2);
  const mesh2 = gauss(root(mesh), 2);
  o.set("seen_max2", top(seen)).set("mesh_max2", top(mesh)).set("seen50_s2", seen2).set("seen50_s6", gauss(strong, 6)).set("mesh_s2", mesh2).set("mesh_s6", gauss(root(mesh), 6));
  const east = gauss(get("mu_2"), 4);
  const north = gauss(get("mv_2"), 4);
  const moved = (v: Layer) =>
    make((i) => {
      const c = i % COLS;
      const r = (i - c) / COLS;
      return Math.max(...[1, 2, 3.5, 5].map((h) => sample(v, COLS, ROWS, c - (east[i]! * 3.6 * h) / CELL_KM, r - (north[i]! * 3.6 * h) / CELL_KM)));
    });
  o.set("seen50_moved", moved(seen2)).set("mesh_moved", moved(mesh2)).set("clim", climate);

  // As a weighted sum can use them.
  const f = (n: string) => o.get(n)!;
  o.set("r_mucape", root(f("mucape"))).set("r_mlcape", root(f("mlcape")));
  o.set("cape_shear", make((i) => Math.sqrt(Math.max(0, f("mucape")[i]!)) * clip(f("shear")[i]!, 0, 30)));
  o.set("l_scp", make((i) => Math.log1p(Math.max(0, f("scp")[i]!)))).set("l_stp", make((i) => Math.log1p(Math.max(0, f("stp")[i]!))));
  o.set("l_clim", make((i) => Math.log(climate[i]! + 0.1))).set("cin", make((i) => clip(f("mlcin")[i]!, -150, 0)));
  for (const n of ["uh25_s4", "uh75_s4", "uh25_s7", "srh1", "srh3"]) o.set(`r_${n}`, root(f(n)));
  return o;
}

export const KINDS = ["any", "tornado", "hail", "wind"] as const;
export type Kind = (typeof KINDS)[number];

/** The tested formula (research/auto-discussions/model.json). */
export interface Formula {
  /** Squares with at least this chance are drawn. */
  cut: number;
  fields: string[];
  /** One weight a field, and the constant last. */
  weights: Record<Kind, number[]>;
  /** For an area's own chance: weights of the log of the sum and of the peak of its squares' chances, and the constant. */
  area: Record<Kind, number[]>;
<<<<<<< HEAD
=======
  /** For a single place's chance: a square's own is too sure when it's high (places.py). */
  place: { a: number; b: number };
>>>>>>> origin/main
}

const chanceOf = (x: number) => 1 / (1 + Math.exp(-x));

/** The chance of a report within 40 km of each square's middle, 2 to 7 hours after the run's time. */
export function chances(fields: ReadonlyMap<string, Layer>, formula: Formula, kind: Kind): Layer {
  const weights = formula.weights[kind];
  const sum = new Float64Array(SIZE).fill(weights[formula.fields.length]!);
  formula.fields.forEach((name, n) => {
    const v = fields.get(name);
    if (!v) throw new Error(`The formula wants ${name}`);
    for (let i = 0; i < SIZE; i++) sum[i]! += weights[n]! * v[i]!;
  });
  return make((i) => chanceOf(sum[i]!));
}

<<<<<<< HEAD
=======
/** What a square's chance is worth for a place in it. */
export const placeChance = (chance: number, { place: { a, b } }: Pick<Formula, "place">) => chanceOf(a * Math.log(chance / (1 - chance)) + b);

>>>>>>> origin/main
/** The chance of at least one report inside an area, from its squares'. */
export function areaChance(squares: readonly number[], chance: Layer, formula: Formula, kind: Kind): number {
  const [a, b, c] = formula.area[kind] as [number, number, number];
  const values = squares.map((s) => chance[s]!);
  return chanceOf(a * Math.log(values.reduce((x, y) => x + y)) + b * Math.log(Math.max(...values)) + c);
}
