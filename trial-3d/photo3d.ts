// Trial: Overture's buildings of a small area with height, and the color their roof has in the USGS aerial photos.
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { Source } from "../scripts/own-map/source";
import { readTile, writeTile, type Layer } from "../src/lib/own-map/mvt";
import { createRequire } from "node:module";
const sharp = createRequire("./package.json")("sharp");
const [, , name, la, lo, r = "1"] = process.argv; const lat = Number(la), lon = Number(lo), R = Number(r), Z = 14, P = 16, K = 2 ** (P - Z);
const D = "./out-3d"; const n = 2 ** Z; const X = Math.floor(((lon + 180) / 360) * n), Y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
const s = await Source.open("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/buildings.pmtiles");
const jobs: (() => Promise<void>)[] = []; const pic = new Map<string, Buffer>(); let none = 0;
for (let x = (X - R) * K; x < (X + R + 1) * K; x++) for (let y = (Y - R) * K; y < (Y + R + 1) * K; y++) jobs.push(async () => {
  const f = `${D}/photo/${x}-${y}.jpg`; if (!existsSync(f)) { const res = await fetch(`https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${P}/${y}/${x}`).catch(() => null); if (!res?.ok) { none++; return; } writeFileSync(f, Buffer.from(await res.arrayBuffer())); }
  const { data } = await sharp(readFileSync(f)).resize(256, 256).removeAlpha().raw().toBuffer({ resolveWithObject: true }).catch(() => ({ data: null })); if (data) pic.set(`${x}-${y}`, data); });
mkdirSync(`${D}/photo`, { recursive: true }); await Promise.all(Array.from({ length: 16 }, async () => { for (let j; (j = jobs.pop()); ) await j(); }));
const varints = (b: Uint8Array) => { const o: number[] = []; let v = 0, k = 1; for (const c of b) { v += (c & 127) * k; if (c & 128) k *= 128; else { o.push(v); v = 0; k = 1; } } return o; };
/** The outer ring of a shape, in the tile's own units. */
const ring = (b: Uint8Array) => { const v = varints(b), pts: [number, number][] = []; let i = 0, x = 0, y = 0; while (i < v.length) { const c = v[i]! & 7, m = v[i]! >> 3; i++; if (c === 7) break; for (let q = 0; q < m; q++) { const a = v[i++]!, d = v[i++]!; x += (a >> 1) ^ -(a & 1); y += (d >> 1) ^ -(d & 1); pts.push([x, y]); } } return pts; };
const inside = (p: [number, number][], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i]!, b = p[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
let all = 0, known = 0, colored = 0;
for (let x = X - R; x <= X + R; x++) for (let y = Y - R; y <= Y + R; y++) {
  const [t] = await s.under(Z, [Z, x, y]); if (!t) continue; const out: Layer = { name: "buildings", extent: 4096, features: [] };
  for (const l of readTile(gunzipSync(t.data), (q) => q === "building" || q === "building_part")) { out.extent = l.extent; for (const f of l.features) {
    if (f.type !== 3 || String(f.props.is_underground).toLowerCase() === "true") continue; if (l.name === "building" && String(f.props.has_parts).toLowerCase() === "true") continue;
    const p = ring(f.shape), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // The middle of the roof's tones: the median of up to 49 points inside, each channel.
    const px: number[][] = []; for (let a = 0.5; a < 7; a++) for (let b = 0.5; b < 7; b++) { const u = x0 + ((x1 - x0) * a) / 7, v = y0 + ((y1 - y0) * b) / 7; if (!inside(p, u, v)) continue; const gx = (x + u / l.extent) * K, gy = (y + v / l.extent) * K; const d = pic.get(`${Math.floor(gx)}-${Math.floor(gy)}`); if (!d) continue; const o = (Math.min(255, Math.floor((gy % 1) * 256)) * 256 + Math.min(255, Math.floor((gx % 1) * 256))) * 3; px.push([d[o]!, d[o + 1]!, d[o + 2]!]); }
    const mid = (k: number) => px.map((q) => q[k]!).sort((a, b) => a - b)[px.length >> 1]!; const rgb = px.length ? [mid(0), mid(1), mid(2)] : null; const lum = rgb ? 0.3 * rgb[0]! + 0.59 * rgb[1]! + 0.11 * rgb[2]! : 0;
    // Shadows and haze tint a photo blue and purple: warm roofs keep most of their color, cold ones little; never quite black.
    const keep = rgb && rgb[0]! > rgb[2]! + 6 ? 0.75 : 0.3; const c = rgb ? "#" + rgb.map((v) => Math.min(238, Math.round((58 + (lum + (v - lum) * keep) * 0.78) / 6) * 6).toString(16).padStart(2, "0")).join("") : null;
    // A size guess where the height isn't known: like most houses, a hall a bit higher.
    const m = (40075016 * Math.cos((lat * Math.PI) / 180)) / n / l.extent; const area = (x1 - x0) * (y1 - y0) * m * m; const h = Number(f.props.height) || Number(f.props.num_floors) * 3.3 || 0; const base = Number(f.props.min_height) || Number(f.props.min_floor) * 3.3 || 0;
    all++; if (h) known++; if (c) colored++; out.features.push({ ...f, props: { h: Math.round((h || (area > 900 ? 7 : area < 60 ? 3 : 5)) * 2) / 2, ...(base ? { m: Math.round(base) } : {}), ...(c ? { c } : {}) } }); } }
  mkdirSync(`${D}/site/${name}/14/${x}`, { recursive: true }); writeFileSync(`${D}/site/${name}/14/${x}/${y}.pbf`, writeTile([out])); }
console.log(name, "buildings", all, "height known", ((100 * known) / all).toFixed(0) + "%", "roof color", ((100 * colored) / all).toFixed(0) + "%", "photos", pic.size, "missing", none); process.exit(0);
