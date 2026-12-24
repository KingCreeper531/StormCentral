import { R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { readGrib } from "./grib";
import { cells, DIRS, KMS, type Evidence } from "./likely";

/**
 * NOAA's hourly short forecast (HRRR, 3 km) as a second opinion on weak echo: whether it rains around a place at the
 * minute the rain would reach the ground. It never draws anything, and it can't hide a stronger storm (rain.ts).
 * Its height of the 0 degree level tells where snow melts (melting.ts). Four fields of two hours are 7 MB, once an hour.
 */
export const HRRR_BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";

/** The fields, as the file's own index calls them: rain in kg/m2/s, echo in the column and 1 km up in dBZ, and in metres above the sea the highest place with 0 degrees: with freezing rain there are two, and snow melts under the upper one. */
const FIELDS = { rain: "PRATE:surface", column: "REFC:entire atmosphere", low: "REFD:1000 m above ground", zero: "HGT:highest tropospheric freezing level" } as const;
type FieldName = keyof typeof FIELDS;

/** A run is there after about an hour. */
const READY_MS = 75 * 60_000;
const HOUR_MS = 3_600_000;
/** Older than this it isn't asked any more: the trees that do without it take over. */
const RUN_MAX_AGE_MS = 4 * HOUR_MS;
/** What's worked out holds for this long. */
const SLOT_MS = HOUR_MS / 2;
/** Rain a beam sees takes this long to the ground. */
const FALL_MS = 10 * 60_000;
const RETRY_MS = 5 * 60_000;
const ANSWER_MS = 30_000;

/** Its grid (Lambert, 3 km steps), and where its first cell is. */
const WIDTH = 1799;
const HEIGHT = 1059;
const RAD = Math.PI / 180;
const EARTH = 6_371_229;
const STEP = 3000;
const CONE = Math.sin(38.5 * RAD);
const SCALE = (Math.cos(38.5 * RAD) * Math.tan(Math.PI / 4 + (38.5 * RAD) / 2) ** CONE) / CONE;
const toPole = (lat: number) => (EARTH * SCALE) / Math.tan(Math.PI / 4 + lat / 2) ** CONE;
const onGrid = (lat: number, lon: number) => {
  const r = toPole(lat);
  const a = CONE * (lon + 97.5 * RAD);
  return { x: r * Math.sin(a), y: toPole(38.5 * RAD) - r * Math.cos(a) };
};
const FIRST = onGrid(21.138123 * RAD, (237.280472 - 360) * RAD);

/** The cell of a place given in radians, or -1 outside. `nearest`: the one at the edge for a place outside. */
export function forecastCell(lat: number, lon: number, nearest = false): number {
  const p = onGrid(lat, lon);
  const i = Math.round((p.x - FIRST.x) / STEP);
  const j = Math.round((p.y - FIRST.y) / STEP);
  if (nearest) return Math.min(HEIGHT - 1, Math.max(0, j)) * WIDTH + Math.min(WIDTH - 1, Math.max(0, i));
  return i < 0 || j < 0 || i >= WIDTH || j >= HEIGHT ? -1 : j * WIDTH + i;
}

/** Mean, or highest, over the square of 2 x `r` + 1 cells around each. */
function square(v: Float32Array, r: number, top: boolean): Float32Array {
  const pass = (from: Float32Array, n: number, lines: number, step: number, line: number) => {
    const out = new Float32Array(from.length);
    for (let j = 0; j < lines; j++) {
      const o = j * line;
      if (top) {
        for (let i = 0; i < n; i++) {
          let most = -Infinity;
          for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) most = Math.max(most, from[o + k * step]!);
          out[o + i * step] = most;
        }
      } else {
        let sum = 0;
        let count = 0;
        for (let i = -r; i < n; i++) {
          if (i + r < n) {
            sum += from[o + (i + r) * step]!;
            count++;
          }
          if (i - r - 1 >= 0) {
            sum -= from[o + (i - r - 1) * step]!;
            count--;
          }
          if (i >= 0) out[o + i * step] = sum / count;
        }
      }
    }
    return out;
  };
  return pass(pass(v, WIDTH, HEIGHT, 1, WIDTH), HEIGHT, WIDTH, WIDTH, 1);
}

/** What the trees are given, one byte a cell: the place itself, and its surroundings of about 20 and 30 km. */
export type Planes = Record<string, Uint8Array>;
/** Millimetres an hour, dBZ and shares as one byte each. The trees only know these. */
const byRate = (v: Float32Array) => Uint8Array.from(v, (x) => Math.min(254, Math.max(0, Math.round(20 * Math.log2(1 + 10 * Math.max(0, x))))));
const byDbz = (v: Float32Array) => Uint8Array.from(v, (x) => Math.min(254, Math.max(0, Math.round((x + 10) * 3))));
/** Steps of 25 m, and 255 where it isn't known. */
const ZERO_STEP_KM = 0.025;
const byHeight = (v: Float32Array) => Uint8Array.from(v, (m) => (m >= 0 && m < 20_000 ? Math.min(254, Math.round(m / 1000 / ZERO_STEP_KM)) : 255));
const byShare = (v: Float32Array) => Uint8Array.from(v, (x) => Math.round(200 * x));

/** `w`: how far between the first hour and the second. */
export function planesOf(first: (name: FieldName) => Float32Array, second: (name: FieldName) => Float32Array, w: number): Planes {
  const out: Planes = {};
  for (const name of Object.keys(FIELDS) as FieldName[]) {
    // One field after the other: each is 8 MB, several times over.
    const now = first(name);
    const either = second(name);
    if (name === "zero") {
      out.zero = byHeight(w < 0.5 ? now : either);
      continue;
    }
    const times = name === "rain" ? 3600 : 1;
    for (let i = 0; i < now.length; i++) {
      const [a, b] = [now[i]!, either[i]!];
      now[i] = ((1 - w) * a + w * b) * times;
      either[i] = Math.max(a, b) * times;
    }
    const pack = name === "rain" ? byRate : byDbz;
    out[`${name}Here`] = pack(now);
    out[`${name}Mean`] = pack(square(now, 3, false));
    out[`${name}Most`] = pack(square(either, 5, true));
    if (name === "rain") out.rainShare = byShare(square(now.map((v) => (v >= 0.1 ? 1 : 0)), 6, false));
  }
  return out;
}

/** The forecast at each cell around a radar where `ask` isn't 0, into the evidence. */
export function askForecast(planes: Planes, lat: number, lon: number, ask: Uint8Array, into: Evidence) {
  const names = Object.keys(planes);
  for (const n of names) into[n] = cells().fill(NaN);
  const [sin1, cos1] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
  for (let a = 0; a < DIRS; a++) {
    const [sin, cos] = [Math.sin((a + 0.5) * RAD), Math.cos((a + 0.5) * RAD)];
    for (let k = 0; k < KMS; k++) {
      const i = a * KMS + k;
      if (!ask[i]) continue;
      const d = (k + 0.5) / R_EARTH_KM;
      const la = Math.asin(sin1 * Math.cos(d) + cos1 * Math.sin(d) * cos);
      const there = lon * RAD + Math.atan2(sin * Math.sin(d) * cos1, Math.cos(d) - sin1 * Math.sin(la));
      const cell = forecastCell(la, there);
      if (cell >= 0) for (const n of names) into[n]![i] = planes[n]![cell]!;
      // In km, for melting.ts; the trees don't ask for it. It changes little from place to place, so past the forecast's
      // edge, over the sea off Florida and beyond, it's the last one inside.
      if (planes.zero) {
        const step = planes.zero[cell >= 0 ? cell : forecastCell(la, there, true)]!;
        into.zero![i] = step === 255 ? NaN : step * ZERO_STEP_KM;
      }
    }
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Fetches the forecast when a new one is due, and works out what it says for a time. */
export class Forecast {
  private hours = new Map<string, Record<FieldName, Uint8Array>>();
  private slot: { at: number; planes: Planes } | null = null;
  private triedAt = -Infinity;
  private asking: Promise<Planes | null> | null = null;
  bytes = 0;

  constructor(
    private readonly address = HRRR_BUCKET,
    private readonly log: (line: string) => void = console.log,
    private readonly load: typeof fetch = fetch,
  ) {}

  private async ask(url: string, range?: string): Promise<Uint8Array | null> {
    const res = await this.load(url, { signal: AbortSignal.timeout(ANSWER_MS), cache: "no-store", ...(range && { headers: { Range: range } }) });
    if (res.status === 404) return null;
    // The whole file is 130 MB: only ever a part of it.
    if (!res.ok || (range && res.status !== 206)) {
      await res.body?.cancel();
      throw new Error(`The forecast answered ${res.status}`);
    }
    const b = new Uint8Array(await res.arrayBuffer());
    this.bytes += b.length;
    return b;
  }

  /** The fields of one hour of a run, still packed, or null when they aren't there. */
  private async hour(run: number, hour: number): Promise<Record<FieldName, Uint8Array> | null> {
    const d = new Date(run);
    const url = `${this.address}/hrrr.${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}/conus/hrrr.t${pad(d.getUTCHours())}z.wrfsfcf${pad(hour)}.grib2`;
    const index = await this.ask(`${url}.idx`);
    if (!index) return null;
    const lines = new TextDecoder().decode(index).split("\n").filter(Boolean).map((l) => l.split(":"));
    const out: Partial<Record<FieldName, Uint8Array>> = {};
    for (const [name, field] of Object.entries(FIELDS) as [FieldName, string][]) {
      // Not the ones over a stretch of time ("0-1 hour ave fcst").
      const i = lines.findIndex((l) => `${l[3]}:${l[4]}` === field && !/\d-\d/.test(l[5] ?? ""));
      const from = Number(lines[i]?.[1]);
      const to = Number(lines[i + 1]?.[1]);
      if (i < 0 || !(to > from)) return null;
      const b = await this.ask(url, `bytes=${from}-${to - 1}`);
      if (!b) return null;
      out[name] = b;
    }
    return out as Record<FieldName, Uint8Array>;
  }

  /** What it says for scans of about this time, or null: it isn't there, or too old. It fetches what's needed, once for all who ask. */
  at(time: number): Promise<Planes | null> {
    this.asking ??= this.work(time).finally(() => (this.asking = null));
    return this.asking;
  }

  private async work(time: number): Promise<Planes | null> {
    const at = Math.round((time + FALL_MS) / SLOT_MS) * SLOT_MS;
    if (this.slot?.at === at) return this.slot.planes;
    const old = this.slot && Math.abs(this.slot.at - at) <= HOUR_MS ? this.slot.planes : null;
    if (Math.abs(time - this.triedAt) < RETRY_MS) return old;
    this.triedAt = time;
    const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
    try {
      for (let run = Math.floor((time - READY_MS) / HOUR_MS) * HOUR_MS; time - run <= RUN_MAX_AGE_MS; run -= HOUR_MS) {
        const lead = (hour - run) / HOUR_MS;
        const parts = [];
        for (const h of [lead, lead + 1]) {
          // Both half hours of an hour come from the same files.
          const got = this.hours.get(`${run} ${h}`) ?? (await this.hour(run, h));
          if (!got) break;
          this.hours.set(`${run} ${h}`, got);
          parts.push(got);
        }
        if (parts.length < 2) continue;
        for (const k of this.hours.keys()) if (!k.startsWith(`${run} `)) this.hours.delete(k);
        const [first, second] = parts as [(typeof parts)[0], (typeof parts)[0]];
        // The old ones go first: they are 19 MB.
        this.slot = null;
        this.slot = { at, planes: planesOf((n) => this.read(first[n]), (n) => this.read(second[n]), (at - hour) / HOUR_MS) };
        this.triedAt = -Infinity;
        return this.slot.planes;
      }
      this.log("The short forecast isn't there. The map goes on without it.");
    } catch (e) {
      this.log(`The short forecast didn't come (${e instanceof Error ? e.message : String(e)}). The map goes on without it.`);
    }
    return old;
  }

  private read(b: Uint8Array): Float32Array {
    const f = readGrib(b);
    if (f.width !== WIDTH || f.height !== HEIGHT) throw new Error("its grid changed");
    return f.values;
  }
}
