import "server-only";
import { cached } from "@/lib/feeds/cache";
import { upstreamJson, USER_AGENT } from "@/lib/feeds/upstream";
import { BBOX_3857, COLUMNS, heightFor, PAD } from "@/lib/living/area";
import { fresh, GAUGE_MS, LEVELS, type Level, type Living, type Part } from "@/lib/living/now";
import { readPng, shrink, slices, writeGray16, type Picture } from "@/lib/living/png";
import { NOHRSC_SNOW } from "@/lib/radar/snow";
import { reachesByGauge } from "./living-reaches";

/**
 * What the ground is like now, for the living map (lib/living). Each source is asked for one picture of the whole
 * country, when there is a new one, and only while somebody has the living map on. Everybody gets the same pictures, and Cloudflare
 * keeps them. A source that fails leaves its part out; the others go on.
 */
const SERVICES = "https://mapservices.weather.noaa.gov";
const RAIN = `${SERVICES}/raster/rest/services/obs/mrms_qpe/ImageServer`;
const GAUGES = `${SERVICES}/eventdriven/rest/services/water/riv_gauges/MapServer/0/query`;
const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi";

const HOUR = 3_600_000;
const MIN = 60_000;
const PICTURE_MS = 40_000;
const AGAIN_MS = 1_500;
const MOST_BYTES = 16_000_000;

interface Ground {
  time: number;
  width: number;
  height: number;
  /** 0 to 255, for each pixel. */
  data: Uint8Array;
  /** Pictures made from it, by size; also those being made, so that whoever asks meanwhile waits for the same one. */
  made: Map<string, Promise<Uint8Array<ArrayBuffer>>>;
}

async function picture(url: string): Promise<Picture> {
  const ask = () => fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(PICTURE_MS), cache: "no-store" });
  let res = await ask();
  if (res.status >= 500) {
    // NOAA's map server stumbles now and then, and has it a moment later.
    await res.body?.cancel();
    await new Promise((r) => setTimeout(r, AGAIN_MS));
    res = await ask();
  }
  if (!res.ok || !res.body || Number(res.headers.get("content-length") ?? 0) > MOST_BYTES) {
    await res.body?.cancel();
    throw new Error(res.ok ? "Too large for a picture of the ground" : `${res.status} for a picture of the ground`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop lets go of the rest.
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > MOST_BYTES) throw new Error("Too large for a picture of the ground");
    parts.push(part);
  }
  return readPng(new Uint8Array(Buffer.concat(parts)));
}

interface Rows<T> {
  features?: { attributes: T }[];
}
const query = <T>(url: string, params: Record<string, string>) => upstreamJson<Rows<T>>(`${url}?${new URLSearchParams({ returnGeometry: "false", f: "json", ...params })}`, { timeoutMs: 20_000 });
const ground = (time: number, p: Pick<Picture, "width" | "height">, data: Uint8Array): Ground => ({ time, width: p.width, height: p.height, data, made: new Map() });

/** NOAA's colors for how deep the snow is, and how much of it that is here: 0 to 255. Less than 0.4 inches has no color there. */
const DEPTHS: readonly [rgb: number, depth: number][] = [
  [0xabc1bf, 70], [0x66c1c4, 105], [0x63a9cb, 140], [0x5079c8, 170], [0x3c3fc2, 195], [0x5720c3, 215], [0x7d01bb, 230], [0xb404b1, 242], [0xa91377, 250], [0x992b50, 255], [0x8b4545, 255],
];
const depthOf = new Map(DEPTHS);

/** Exported for its test. */
export async function snowDepths(p: Picture): Promise<Uint8Array> {
  const out = new Uint8Array(p.width * p.height);
  let strange = 0;
  const pause = slices();
  for (let i = 0; i < out.length; i++) {
    if (i % p.width === 0) await pause();
    const o = p.palette ? p.data[i]! * 3 : i * p.channels;
    const from = p.palette ?? p.data;
    const seen = p.palette ? (p.alpha?.[p.data[i]!] ?? 255) : p.channels === 4 ? p.data[o + 3]! : 255;
    if (!seen) continue;
    const depth = depthOf.get((from[o]! << 16) | (from[o + 1]! << 8) | from[o + 2]!);
    if (depth) out[i] = depth;
    else strange++;
  }
  // Other colors than these mean that they have changed theirs, and nobody knows what is snow.
  if (strange > out.length * 0.01) throw new Error("The snow map's colors aren't the ones we know");
  return out;
}

/** The snow on the ground, a pixel to about a mile. */
async function snow(): Promise<Ground> {
  const rows = await query<{ idp_validtime: number; category: number }>(`${NOHRSC_SNOW}/2/query`, { where: "1=1", outFields: "idp_validtime,category" });
  const time = Math.max(...(rows.features ?? []).filter((f) => f.attributes.category === 1).map((f) => f.attributes.idp_validtime));
  if (!Number.isFinite(time)) throw new Error("The snow map doesn't say of when it is");
  return same("snow", time, async () => {
    const width = 4096;
    const q = new URLSearchParams({ bbox: BBOX_3857, bboxSR: "3857", imageSR: "3857", size: `${width},${heightFor(width)}`, format: "png8", transparent: "true", layers: "show:3", f: "image" });
    const p = await picture(`${NOHRSC_SNOW}/export?${q}`);
    return ground(time, p, await snowDepths(p));
  });
}

/** Rain of the last six hours in millimeters, and how wet that leaves the ground here. Drizzle dries while it falls. */
const WET = { from: [1, 2.5, 5, 10, 20, 40], to: [500], values: [45, 95, 140, 185, 225, 255] };
async function wet(): Promise<Ground> {
  const rows = await query<{ idp_validendtime: number }>(`${RAIN}/query`, { where: "name='conus_QPE_06H'", outFields: "idp_validendtime" });
  const time = Math.max(...(rows.features ?? []).map((f) => f.attributes.idp_validendtime));
  if (!Number.isFinite(time)) throw new Error("The rain map doesn't say of when it is");
  return same("wet", time, async () => {
    const width = 1024;
    const edges = [...WET.from, ...WET.to];
    // Not smoothed by them: their smoothing takes the number that stands for "no radar" for a cloudburst.
    const q = new URLSearchParams({
      bbox: BBOX_3857, bboxSR: "3857", imageSR: "3857", size: `${width},${heightFor(width)}`, format: "png", interpolation: "RSP_NearestNeighbor", f: "image",
      mosaicRule: JSON.stringify({ mosaicMethod: "esriMosaicAttribute", where: "name='conus_QPE_06H'", sortField: "objectid" }),
      renderingRule: JSON.stringify({ rasterFunction: "Remap", rasterFunctionArguments: { InputRanges: WET.from.flatMap((n, i) => [n, edges[i + 1]!]), OutputValues: WET.values, AllowUnmatched: false }, outputPixelType: "U8" }),
    });
    const p = await picture(`${RAIN}/exportImage?${q}`);
    if (p.channels !== 1) throw new Error("Not the rain map we asked for");
    // Whatever isn't one of ours is "no rain", or "nobody knows".
    const known = new Set(WET.values);
    return ground(time, p, p.data.map((v) => (known.has(v) ? v : 0)));
  });
}

/**
 * How green the land is (NASA's vegetation index of the last eight days, 0 to 1), from the picture's colors: up to
 * 0.32 from white to brown, and from there ever deeper green. Where snow or clouds hid it, what lies around it.
 */
export function greenness(p: Picture): Uint8Array {
  const { width, height, data, channels } = p;
  if (channels !== 4) throw new Error("Not the vegetation map we asked for");
  const by = width / 256;
  const [w, h] = [256, Math.floor(height / by)];
  let sum = new Float32Array(w * h);
  let count = new Float32Array(w * h);
  for (let y = 0; y < h * by; y++)
    for (let x = 0; x < w * by; x++) {
      const o = (y * width + x) * 4;
      if (!data[o + 3]) continue;
      const [r, g] = [data[o]!, data[o + 1]!];
      const i = Math.floor(y / by) * w + Math.floor(x / by);
      sum[i]! += g > r ? Math.min(1, 0.345 + (198 - g) * 0.0049) : Math.min(0.32, (241 - r) * 0.0033);
      count[i]!++;
    }
  for (let i = 0; i < sum.length; i++) if (count[i]! < by) [sum[i], count[i]] = [0, 0];
  // Gaps close from their edges, a few pixels each time; far out at sea it stays 0.
  for (let round = 0; round < 24; round++) {
    const [nextSum, nextCount] = [sum.slice(), count.slice()];
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (count[i]) continue;
        for (const j of [i - 1, i + 1, i - w, i + w]) {
          if (!count[j]) continue;
          nextSum[i]! += sum[j]! / count[j]!;
          nextCount[i]!++;
        }
      }
    [sum, count] = [nextSum, nextCount];
  }
  return Uint8Array.from(sum, (s, i) => (count[i] ? Math.round((255 * s) / count[i]!) : 0));
}

async function green(): Promise<Ground> {
  const DAY = 24 * HOUR;
  const today = Math.floor(Date.now() / DAY) * DAY;
  // Today's is made in the course of the day. A day that isn't there yet comes back empty.
  for (const time of [today - DAY, today - 2 * DAY, today - 3 * DAY]) {
    const kept = last.get("green");
    if (kept?.time === time) return kept;
    const q = `SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_NOAA20_NDVI_8Day&CRS=EPSG:3857&BBOX=${BBOX_3857}&WIDTH=1024&HEIGHT=${heightFor(1024)}&FORMAT=image/png&TIME=${new Date(time).toISOString().slice(0, 10)}`;
    const p = await picture(`${GIBS}?${q}`);
    let seen = 0;
    if (p.channels === 4) for (let i = 3; i < p.data.length; i += 4) if (p.data[i]) seen++;
    // More than half of the area is land, and most of it is seen within eight days.
    if (seen > (p.width * p.height) / 4) return same("green", time, async () => ground(time, { width: 256, height: heightFor(256) }, greenness(p)));
  }
  throw new Error("No vegetation map of the last days");
}

interface GaugeRow {
  gaugelid: string;
  status: string;
  obstime: string;
}
async function rivers(): Promise<Rivers> {
  const rows = await query<GaugeRow>(GAUGES, { where: `status IN (${LEVELS.map((l) => `'${l}'`).join(",")})`, outFields: "gaugelid,status,obstime" });
  return highRivers((rows.features ?? []).map((f) => f.attributes), await reachesByGauge(), Date.now());
}
type Rivers = NonNullable<Living["rivers"]>;

/** Throws when nobody can say how high the rivers are: "none is high" is only said by gauges that tell. Exported for its test. */
export function highRivers(gauges: readonly GaugeRow[], reaches: Readonly<Record<string, number[][]>>, now: number): Rivers {
  // Somewhere in the country one always is: around 200 on a quiet winter's day.
  if (!gauges.length) throw new Error("No high river in the whole country: that isn't believable");
  const high: Partial<Record<Level, number[][]>> = {};
  let [newest, oldest] = [0, Infinity];
  for (const g of gauges) {
    const time = Date.parse(`${g.obstime.replace(" ", "T")}Z`);
    if (!(now - time < GAUGE_MS && time - now < HOUR)) continue;
    newest = Math.max(newest, time);
    const lines = reaches[g.gaugelid];
    if (!lines) continue;
    oldest = Math.min(oldest, time);
    (high[g.status as Level] ??= []).push(...lines);
  }
  if (!newest) throw new Error("The river gauges have stopped telling");
  return { time: newest, oldest: Math.min(oldest, newest), high };
}

type Name = Part | "rivers";
const HOW_LONG: Record<Name, number> = { snow: HOUR, wet: 20 * MIN, green: 3 * HOUR, rivers: 15 * MIN };
/** A source that failed is left alone for this long. */
const REST_MS = 2 * MIN;
const failed = new Map<Name, number>();
async function load<T>(name: Name, ask: () => Promise<T>): Promise<T> {
  if (Date.now() - (failed.get(name) ?? -Infinity) < REST_MS) throw new Error(`${name}: failed a moment ago`);
  try {
    return await ask();
  } catch (err) {
    failed.set(name, Date.now());
    console.warn("[living]", name, err instanceof Error ? err.message : err);
    throw err;
  }
}
const kept = <T>(name: Name, ask: () => Promise<T>) =>
  cached<T>(`living:${name}`, HOW_LONG[name], () => load(name, ask), name === "rivers" ? { staleMs: HOUR, behindMs: 15 * MIN } : { staleMs: 6 * HOUR, behindMs: HOUR });

/** The last picture of each part: the source is only asked for another when it has one. */
const last = new Map<Part, Ground>();
async function same(part: Part, time: number, make: () => Promise<Ground>): Promise<Ground> {
  const before = last.get(part);
  if (before?.time === time) return before;
  const made = await make();
  last.set(part, made);
  return made;
}
const LOAD = { snow, wet, green };
const part = (name: Part) => kept<Ground>(name, LOAD[name]);

/** Nobody waits longer than this for a part. It goes on loading, and the next answer has it. */
const PATIENCE_MS = 6_000;
async function soon<T>(asked: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), PATIENCE_MS)));
  try {
    return await Promise.race([asked.catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
const timeOf = (name: Part, of: Ground | null) => (of && fresh(name, of.time, Date.now()) ? of.time : null);

/** What there is, and of when. Parts that failed, hang or are too old are null. */
export async function livingNow(): Promise<Living> {
  const [s, w, g, r] = await Promise.all([soon(part("snow")), soon(part("wet")), soon(part("green")), soon(kept("rivers", rivers))]);
  // One that hangs may have an older picture that still holds.
  return { snow: timeOf("snow", s ?? last.get("snow") ?? null), wet: timeOf("wet", w ?? last.get("wet") ?? null), green: timeOf("green", g ?? last.get("green") ?? null), rivers: r && fresh("rivers", r.time, Date.now()) ? r : null };
}

/** So many pictures are made at a time; the others wait. */
const AT_ONCE = 2;
let making = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(make: () => Promise<T>): Promise<T> {
  if (making >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else making++;
  try {
    return await make();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else making--;
  }
}

/** One of its pictures, or null: that one isn't the current one. Which sizes there are says readPictureName. */
export async function livingPicture(name: Part, time: number, width: number | null, piece: [number, number] | null): Promise<Uint8Array<ArrayBuffer> | null> {
  let g = last.get(name);
  // After a restart somebody may ask for a picture before anybody has asked what there is. A name that can't be the current one asks nobody.
  if (!g && fresh(name, time, Date.now())) g = (await soon(part(name))) ?? undefined;
  if (!g || g.time !== time) return null;
  const key = piece ? piece.join("-") : `${width}`;
  let made = g.made.get(key);
  if (!made) {
    made = inTurn(() => (piece ? cut(g, piece) : whole(name, g, width!)));
    g.made.set(key, made);
    made.catch(() => g.made.delete(key));
  }
  return made;
}

async function whole(name: Part, g: Ground, width: number): Promise<Uint8Array<ArrayBuffer>> {
  let data = width === g.width ? g.data : await shrink(g.data, g.width, g.height, g.width / width);
  // Eight steps are enough for snow from far away, and weigh a fifth less.
  if (name === "snow") data = data.map((v) => Math.min(238, Math.round(v / 34) * 34));
  return writeGray16(data, width, heightFor(width));
}

async function cut({ data, width, height }: Ground, [column, row]: [number, number]): Promise<Uint8Array<ArrayBuffer>> {
  const side = width / COLUMNS;
  const n = side + 2 * PAD;
  const out = new Uint8Array(n * n);
  const within = (v: number, end: number) => Math.min(end - 1, Math.max(0, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = data[within(row * side + y - PAD, height) * width + within(column * side + x - PAD, width)]!;
  return writeGray16(out, n, n);
}
