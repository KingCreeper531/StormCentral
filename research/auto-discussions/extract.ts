/**
 * Loads the few HRRR and MRMS fields for a list of days, brings them to 18 km squares and keeps only those.
 * Usage: node extract.mjs <days file> <out folder> <part> <parts>   (a day a line, YYYYMMDD)
 * Writes one file per run, <YYYYMMDDHH>.bin.gz: the layers of LAYERS as Int16, value = number * scale.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync, inflateSync } from "node:zlib";
import { readGrib2 } from "../../src/lib/auto-outlook/grib2";
import { COLS, ROWS, squareOf, toSquares } from "../../src/lib/auto-outlook/grid";

type How = "mean" | "max";
/** Field in the .idx, name, step between the whole numbers kept, factor first applied. */
const STORM: [string, string, number, number, How][] = [
  ["MXUPHL:5000-2000", "uh25", 0.1, 1, "max"],
  ["MXUPHL:2000-0 m", "uh02", 0.01, 1, "max"],
  ["MAXREF:1000 m", "ref", 0.01, 1, "max"],
  ["MAXUVV:", "up", 0.01, 1, "max"],
  ["WIND:10 m", "wind", 0.01, 1, "max"],
  ["HAIL:surface", "hail", 0.01, 1000, "max"],
  ["HAIL:0.1 sigma", "hailLow", 0.01, 1000, "max"],
  ["LTNG:entire", "ltng", 0.01, 1, "max"],
];
const AIR: [string, string, number, number, How][] = [
  ["CAPE:surface", "sbcape", 1, 1, "mean"], ["CIN:surface", "sbcin", 0.1, 1, "mean"],
  ["CAPE:90-0", "mlcape", 1, 1, "mean"], ["CIN:90-0", "mlcin", 0.1, 1, "mean"],
  ["CAPE:255-0", "mucape", 1, 1, "mean"], ["CAPE:0-3000", "cape3", 0.1, 1, "mean"],
  ["HLCY:3000-0", "srh3", 0.1, 1, "mean"], ["HLCY:1000-0", "srh1", 0.1, 1, "mean"],
  ["VUCSH:0-6000", "su", 0.01, 1, "mean"], ["VVCSH:0-6000", "sv", 0.01, 1, "mean"],
  ["TMP:2 m", "t2", 0.01, 1, "mean"], ["DPT:2 m", "td2", 0.01, 1, "mean"],
  ["TMP:500 mb", "t500", 0.01, 1, "mean"], ["TMP:700 mb", "t700", 0.01, 1, "mean"],
  ["PWAT:", "pwat", 0.01, 1, "mean"], ["EFHL:", "esrh", 0.1, 1, "mean"],
  ["USTM:", "mu", 0.01, 1, "mean"], ["VSTM:", "mv", 0.01, 1, "mean"],
];
/** What older .idx files call a field. */
const OLD_NAMES: Record<string, string> = { "EFHL:": "var discipline=0 center=7 local_table=1 parmcat=7 parm=204:surface" };
const RUNS = [12, 15, 18, 21, 24, 27, 30, 33];
const STORM_HOURS = [3, 4, 5, 6, 7];
const AIR_HOURS = [2, 5];
const MRMS: [string, string, number][] = [["MESH_Max_60min_00.50", "mesh", 0.1], ["MergedReflectivityQCComposite_00.50", "seen", 0.1]];

export const LAYERS = [
  ...STORM_HOURS.flatMap((h) => STORM.map(([, name, step]) => ({ name: `${name}_${h}`, step }))),
  ...AIR_HOURS.flatMap((h) => AIR.map(([, name, step]) => ({ name: `${name}_${h}`, step }))),
  ...MRMS.map(([, name, step]) => ({ name, step })),
];

const HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";
const RADAR = "https://noaa-mrms-pds.s3.amazonaws.com";
const [, , daysFile, out, part, parts] = process.argv as [string, string, string, string, string, string];
const size = COLS * ROWS;
let bytes = 0;

async function get(url: string, range?: string): Promise<Uint8Array | null> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { headers: range ? { Range: `bytes=${range}` } : {}, signal: AbortSignal.timeout(60_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const b = new Uint8Array(await res.arrayBuffer());
      bytes += b.length;
      return b;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
}

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;

/** Loads the wanted fields of one file, neighbours in one request. */
async function fields(url: string, wanted: typeof AIR): Promise<Map<string, Float32Array> | null> {
  const idx = await get(`${url}.idx`);
  if (!idx) return null;
  const lines = new TextDecoder().decode(idx).trim().split("\n").map((l) => l.split(":"));
  const found = wanted.map((w) => {
    const i = lines.findIndex((l) => `${l[3]!}:${l[4]!}`.startsWith(w[0]) || `${l[3]!}:${l[4]!}` === OLD_NAMES[w[0]]!);
    if (i < 0) throw new Error(`${w[0]} is not in ${url}`);
    return { w, start: Number(lines[i]![1]!), end: i + 1 < lines.length ? Number(lines[i + 1]![1]!) - 1 : NaN };
  }).sort((a, b) => a.start - b.start);
  const groups: (typeof found)[] = [];
  for (const f of found) {
    const last = groups.at(-1);
    if (last && f.start === last.at(-1)!.end + 1) last.push(f);
    else groups.push([f]);
  }
  const result = new Map<string, Float32Array>();
  await Promise.all(groups.map(async (g) => {
    const b = await get(url, `${g[0]!.start}-${g.at(-1)!.end || ""}`);
    if (!b) throw new Error(`${url} went away`);
    for (const f of g) {
      const v = toSquares(readGrib2(b.subarray(f.start - g[0]!.start)).values, f.w[4]);
      if (f.w[3] !== 1) for (let i = 0; i < v.length; i++) v[i]! *= f.w[3];
      result.set(f.w[1], v);
    }
  }));
  return result;
}

let squares: Int32Array | null = null;
/** The newest radar picture of a kind at or before `time`, at most 10 minutes older. */
async function radar(product: string, time: Date): Promise<Float32Array | null> {
  const day = stamp(time);
  const from = new Date(time.getTime() - 11 * 60_000);
  const prefix = `CONUS/${product}/${day}/MRMS_${product}_${day}-`;
  const after = `${prefix}${pad(from.getUTCHours())}${pad(from.getUTCMinutes())}`;
  const list = await get(`${RADAR}/?list-type=2&max-keys=8&prefix=${prefix}&start-after=${after}`);
  const last = `${prefix}${pad(time.getUTCHours())}${pad(time.getUTCMinutes())}59`;
  const key = [...new TextDecoder().decode(list!).matchAll(/<Key>([^<]*)/g)].map((m) => m[1]!).filter((k) => k <= last).at(-1);
  if (!key) return null;
  const f = readGrib2(gunzipSync((await get(`${RADAR}/${key}`))!), inflateSync);
  if (f.nx !== 7000 || f.ny !== 3500) throw new Error("MRMS: another grid");
  if (!squares) {
    // Every second point each way, 2 km, is plenty for squares of 18 km.
    squares = new Int32Array(3500 * 1750);
    for (let y = 0; y < 1750; y++) for (let x = 0; x < 3500; x++) squares[y * 3500 + x] = squareOf(54.995 - y * 0.02, -129.995 + x * 0.02);
  }
  const v = new Float32Array(size);
  for (let y = 0; y < 1750; y++) {
    for (let x = 0; x < 3500; x++) {
      const s = squares[y * 3500 + x]!;
      if (s < 0) continue;
      const at = 2 * y * 7000 + 2 * x;
      const top = Math.max(f.values[at]!, f.values[at + 1]!, f.values[at + 7000]!, f.values[at + 7001]!);
      if (top > v[s]!) v[s] = top;
    }
  }
  return v;
}

async function run(day: string, hour: number) {
  const time = new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8), hour));
  const name = `${stamp(time)}${pad(time.getUTCHours())}`;
  const file = `${out}/${name}.bin.gz`;
  if (existsSync(file)) return;
  const url = (h: number) => `${HRRR}/hrrr.${stamp(time)}/conus/hrrr.t${pad(time.getUTCHours())}z.wrfsfcf${pad(h)}.grib2`;
  const seenAt = new Date(time.getTime() + 70 * 60_000);
  const [storm, air, obs] = await Promise.all([
    Promise.all(STORM_HOURS.map((h) => fields(url(h), STORM))),
    Promise.all(AIR_HOURS.map((h) => fields(url(h), AIR))),
    Promise.all(MRMS.map(([p]) => radar(p, seenAt))),
  ]);
  if ([...storm, ...air].includes(null)) return void console.log(`MISSING ${name} HRRR`);
  obs.forEach((o, i) => o ?? console.log(`MISSING ${name} ${MRMS[i]![1]}`));
  const data = new Int16Array(LAYERS.length * size);
  LAYERS.forEach(({ name: layer, step }, n) => {
    const [field, h] = layer.split("_") as [string, string | undefined];
    const v = h === undefined ? obs[MRMS.findIndex((m) => m[1] === layer)]!
      : (storm[STORM_HOURS.indexOf(+h)]?.get(field) ?? air[AIR_HOURS.indexOf(+h)]?.get(field));
    for (let i = 0; i < size; i++) data[n * size + i] = !v || Number.isNaN(v[i]!) ? -32768 : Math.max(-32767, Math.min(32767, Math.round(v[i]! / step)));
  });
  writeFileSync(`${file}.tmp`, gzipSync(new Uint8Array(data.buffer), { level: 1 }));
  renameSync(`${file}.tmp`, file);
}

writeFileSync(`${out}/layers.json`, JSON.stringify({ rows: ROWS, cols: COLS, layers: LAYERS }));
const jobs = readFileSync(daysFile, "utf8").trim().split("\n").flatMap((d) => RUNS.map((h) => [d, h] as const)).filter((_, i) => i % +parts === +part);
let next = 0;
let failed = 0;
await Promise.all([0, 1, 2].map(async () => {
  while (next < jobs.length) {
    const [d, h] = jobs[next++]!;
    try {
      await run(d, h);
    } catch (e) {
      failed++;
      console.log(`FAILED ${d} ${h} ${e}`);
    }
    if (next % 20 === 0) console.log(`${new Date().toISOString()} ${next}/${jobs.length} ${(bytes / 1e9).toFixed(1)} GB`);
  }
}));
console.log(`DONE failed ${failed}, ${(bytes / 1e9).toFixed(1)} GB`);
