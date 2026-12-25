/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
/**
 * One past tornado as the trial page plays it back: what the radar showed at each moment, as a live run would have had it.
 *   node data.mjs <case number> <id> <name> <time zone> <out-3d/site> [--houses]
 * Scans: NOAA's NEXRAD archive. Path: NOAA's damage survey. Warnings: Iowa State's archive. Buildings: Overture Maps.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import { Source } from "../../scripts/own-map/source";
import { basemapUrl } from "../../src/lib/map/style";
import { readTile, writeTile, type Layer } from "../../src/lib/own-map/mvt";
import { azimuthIndex, levelAt, type Sweep } from "../../src/lib/pro/nexrad/sweep";
import { sweepColors } from "../../src/lib/pro/nexrad/sweep-colors";
import { RADII } from "../../src/lib/pro/rotation/ahead";
import { DEBRIS_HOLDS } from "../../src/lib/pro/rotation/debris";
import { BEAM_DEG } from "../../src/lib/pro/rotation/beam";
import { motionAhead, type Column, type Look, type Track } from "../../src/lib/pro/rotation/track";
import { DECODED_SCALES } from "../../src/lib/pro/scales";
import { debrisAt, follow, looksOf, truthOf, type Read } from "./measure/count";
import { placeFrom } from "./measure/place";
import { fromRadar, open, readVolume, volumes, type Scan } from "./measure/scans";

const sharp = createRequire(process.cwd() + "/package.json")("sharp");
const [, , number, id, name, tz, site] = process.argv as string[];
const c = (JSON.parse(readFileSync("trial-3d/rotation/measure/cases.json", "utf8")) as any[])[+number!], tor = c.tornado;
const set = JSON.parse(readFileSync("trial-3d/rotation/settings.json", "utf8"));
/** The last ray plus the slow end of the way here, and the time to work it out. */
const LATE_MS = 23_000;
const dir = `${site}/rotation/${id}`;
mkdirSync(dir, { recursive: true });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ask = async (u: string) => { for (let k = 0; ; k++) { const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }).catch(() => null); if (r?.ok) return r; if (k > 3 || r?.status === 404) throw new Error(`${r?.status} ${u}`); await wait(1500 * (k + 1)); } };

/** The warnings' archive is slow: what has come once is kept. */
const kept = async (u: string) => { const f = `out-3d/cache/${u.replace(/[^a-zA-Z0-9]+/g, "-").slice(-120)}`; if (existsSync(f)) return readFileSync(f, "utf8"); const s = await (await ask(u)).text(); mkdirSync("out-3d/cache", { recursive: true }); writeFileSync(f, s); return s; };

// The scans, read as in the measurement.
const files = await volumes("K" + c.radar, c.a * 1000, c.b * 1000), scans: Scan[] = [], echoes: Sweep[] = [], pictures = new Map<number, Sweep>();
const lats: number[] = tor.lat, lons: number[] = tor.lon, mid = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: (Math.min(...lons) + Math.max(...lons)) / 2 };
let radar: any = null, bytes = 0;
for (const f of files) { const v = await open(f); const r = readVolume(v, (s) => ({ ...fromRadar(s, mid.lat, mid.lon), km: 60 }), echoes); bytes += v.length; radar ??= r.radar; scans.push(...r.scans); for (const e of echoes) pictures.set(e.time, e); }
const looks = looksOf(scans);
const read: Read = { c, radar, looks, truth: truthOf(tor, radar), from: tor.t0 * 1000, to: tor.t1 * 1000 };
const told = follow(read, set.follow);

/** Which track the page follows at each scan: the measurement's, and before the tornado the one that becomes it. */
const main = new Map<Look, Track | null>(told.steps.map((s) => [s.look, s.followed]));
const first = told.steps.find((s) => s.followed)?.followed ?? null;
const { Tracker } = await import("../../src/lib/pro/rotation/track");
const tracker = new Tracker(set.follow), r5 = (x: number) => Math.round(x * 1e5) / 1e5, r2 = (x: number) => Math.round(x * 100) / 100;
const at = (x: number, y: number) => { const p = placeFrom(radar, x, y); return [r5(p.lon), r5(p.lat)]; };
const pack = (t: Track, q: Column) => { const m = motionAhead({ columns: t.columns.slice(0, t.columns.indexOf(q) + 1) }, set.follow); return {
  id: t.id, seen: Math.round(q.time), at: at(q.x, q.y), km: r2(Math.hypot(q.x, q.y)), speed: Math.round(q.speed), motion: [r2(m.east), r2(m.north)], debris: DEBRIS_HOLDS && debrisAt(q, set.debris),
  levels: q.levels.map((l) => { const thick = Math.hypot(l.x, l.y) * BEAM_DEG * Math.PI / 180; return [...at(l.x, l.y), Math.round(Math.max(0, l.z - thick / 2) * 1000), Math.round((l.z + thick / 2) * 1000), Math.round(Math.max(l.across, thick) * 1000), Math.round(l.speed)]; }) }; };
const frames: any[] = [];
let k = 0;
for (const look of looks) {
  const shown = tracker.look(look), f = main.get(look), id0 = f?.id ?? first?.id ?? -1;
  // The echo under it, as a picture of the lowest scan.
  const e = [...pictures.values()].filter((q) => Math.abs(q.time - look.time) < 120_000).sort((a, b) => Math.abs(a.time - look.time) - Math.abs(b.time - look.time))[0];
  let picture: any = null;
  if (e) { picture = `${k}.webp`; await echo(e, `${dir}/${picture}`); }
  frames.push({ end: Math.round(look.time), here: Math.round(look.time + LATE_MS), follow: f?.over ? null : id0, columns: shown.map((t) => pack(t, t.columns.at(-1)!)), picture });
  k++;
}
/** A square of 120 km around the middle, in the map's own projection. */
function box() { const d = 0.62; return { w: mid.lon - d / Math.cos((mid.lat * Math.PI) / 180), e: mid.lon + d / Math.cos((mid.lat * Math.PI) / 180), s: mid.lat - d, n: mid.lat + d }; }
async function echo(s: Sweep, file: string) {
  const N = 512, b = box(), my = (la: number) => Math.asinh(Math.tan((la * Math.PI) / 180)), color = sweepColors(s, DECODED_SCALES.ref), lut = azimuthIndex(s), out = Buffer.alloc(N * N * 4);
  for (let j = 0; j < N; j++) { const la = (Math.atan(Math.sinh(my(b.n) + ((my(b.s) - my(b.n)) * (j + 0.5)) / N)) * 180) / Math.PI;
    for (let i = 0; i < N; i++) { const l = levelAt(s, la, b.w + ((b.e - b.w) * (i + 0.5)) / N, lut); if (l < 2 || !(s.table[l]! >= 10)) continue; out.set(color.subarray(l * 4, l * 4 + 4), (j * N + i) * 4); } }
  await sharp(out, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 70, alphaQuality: 80 }).toFile(file);
}

console.log("scans read", frames.length);
// The warnings as they stood, with their own words.
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z", polygons = new Map<string, any>();
const minutes: number[] = []; for (let t = c.a * 1000; t <= c.b * 1000; t += 180_000) minutes.push(t);
await Promise.all([0, 1, 2].map(async () => { for (let t; (t = minutes.shift()); ) {
  const d = JSON.parse(await kept(`https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts=${iso(t)}`));
  for (const f of d.features) { const p = f.properties; if (p.phenomena !== "TO" || p.significance !== "W") continue; const v = f.geometry.coordinates.flat(3) as number[], x = v.filter((_, i) => i % 2 === 0).reduce((a, q) => a + q, 0) / (v.length / 2), y = v.filter((_, i) => i % 2).reduce((a, q) => a + q, 0) / (v.length / 2); if (Math.hypot((x - mid.lon) * 90, (y - mid.lat) * 111) < 90) polygons.set(p.product_id + p.eventid, f); }
  await wait(300);
} }));
console.log("polygons", polygons.size);
const warnings = [];
for (const f of polygons.values()) { const p = f.properties, text = await kept(`https://mesonet.agron.iastate.edu/api/1/nwstext/${p.product_id}`).catch(() => ""); await wait(200); if (!text) console.log("no text:", p.product_id);
  warnings.push({ from: Date.parse(p.polygon_begin), to: Date.parse(p.polygon_end), tag: p.tornadotag ?? null, source: /SOURCE\.\.\.([\s\S]*?)\n\s*\n/.exec(text)?.[1]?.replace(/\s+/g, " ").trim() ?? null, shape: f.geometry }); }

// Towns for the words, from the map's own tiles.
const style = (await (await ask(basemapUrl("dark"))).json()) as any, vector = Object.values(style.sources).find((s: any) => s.type === "vector") as any, tiles: string = vector.tiles?.[0] ?? ((await (await ask(vector.url)).json()) as any).tiles[0], towns = new Map<string, number[]>(), Z = 10, n = 2 ** Z, b = box();
const tx = (lo: number) => Math.floor(((lo + 180) / 360) * n), ty = (la: number) => Math.floor(((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n);
for (let x = tx(b.w); x <= tx(b.e); x++) for (let y = ty(b.n); y <= ty(b.s); y++) {
  let raw = new Uint8Array(await (await ask(tiles.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y)))).arrayBuffer()); if (raw[0] === 0x1f) raw = new Uint8Array(gunzipSync(raw));
  for (const l of readTile(raw, (q) => q === "places")) for (const f of l.features) { if (f.props.kind !== "locality" || !/city|town|village/.test(String(f.props.kind_detail))) continue; const v: number[] = []; let acc = 0, m = 1; for (const q of f.shape) { acc += (q & 127) * m; if (q & 128) m *= 128; else { v.push(acc); acc = 0; m = 1; } }
    const px = (v[1]! >> 1) ^ -(v[1]! & 1), py = (v[2]! >> 1) ^ -(v[2]! & 1); towns.set(String(f.props["name:en"] ?? f.props.name), [r5(((x + px / l.extent) / n) * 360 - 180), r5((Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / l.extent)) / n))) * 180) / Math.PI)]); }
}
const data = { id, name, tz, rating: tor.ef, radar: { id: "K" + c.radar, at: [r5(radar.lon), r5(radar.lat)] }, miles: c.miles, start: tor.t0 * 1000, stop: tor.t1 * 1000, path: { at: tor.lon.map((lo: number, i: number) => [lo, tor.lat[i]]), knots: tor.knots }, frames, warnings, towns: [...towns], box: b, radii: RADII };
writeFileSync(`${dir}.json`, JSON.stringify(data));
if (!towns.size) throw new Error("no towns for the words");
console.log(id, "scans", frames.length, "followed", frames.filter((f) => f.columns.some((q: any) => q.id === f.follow)).length, "debris", frames.filter((f) => f.columns.some((q: any) => q.id === f.follow && q.debris)).length, "warnings", warnings.length, [...new Set(warnings.map((w) => `${w.tag}: ${w.source}`))].join(" | "), "towns", towns.size, "volumes", files.length, "KB", Math.round(JSON.stringify(data).length / 1000));

if (process.argv.includes("--houses")) {
  const src = await Source.open("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/buildings.pmtiles"), m = 2 ** 14, want = new Set<string>(), truth = read.truth!;
  const X = (lo: number) => Math.floor(((lo + 180) / 360) * m), Y = (la: number) => Math.floor(((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * m);
  for (let t = tor.t0 * 1000; t <= tor.t1 * 1000; t += 20_000) { const p = truth(t); if (!p) continue; for (const dx of [-1.5, 0, 1.5]) for (const dy of [-1.5, 0, 1.5]) { const q = placeFrom(radar, p.x + dx, p.y + dy); want.add(`${X(q.lon)}/${Y(q.lat)}`); } }
  const jobs = [...want]; let count = 0, size = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.pop()); ) { const [x, y] = j.split("/").map(Number) as [number, number], [t] = await src.under(14, [14, x, y]); if (!t) continue; const out: Layer = { name: "buildings", extent: 4096, features: [] };
    for (const l of readTile(gunzipSync(t.data), (q) => q === "building" || q === "building_part")) { out.extent = l.extent; for (const f of l.features) { if (f.type !== 3 || String(f.props.is_underground).toLowerCase() === "true" || (l.name === "building" && String(f.props.has_parts).toLowerCase() === "true")) continue; const h = Number(f.props.height) || Number(f.props.num_floors) * 3.3 || 0; count++; out.features.push({ ...f, props: h ? { h: Math.round(h) } : {} }); } }
    const a = writeTile([out]); size += a.length; mkdirSync(`${dir}/14/${x}`, { recursive: true }); writeFileSync(`${dir}/14/${x}/${y}.pbf`, a); } }));
  console.log("  buildings", count, "tiles", want.size, "KB", Math.round(size / 1000));
}
process.exit(0);
