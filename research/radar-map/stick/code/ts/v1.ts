// Our first version as planned (PLAN.md 3 and 4): every radar's lowest tilt, cleaned, joined by the lowest beam above the sea.
// node v1.mjs <dir with list.json> <out.bin>   -> one byte a cell on NOAA's grid, twice as fine (0.005 degrees), and <out.bin>.pts
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { clean } from "./cleanb";
import { readFileSync, writeFileSync } from "node:fs";
const D = Math.PI / 180, KA = (4 / 3) * R_EARTH_KM, MAX = 460, dir = process.argv[2]!;
const all = JSON.parse(readFileSync(dir + "/list.json", "utf8")) as Record<string, Record<string, [string, number, number]> | null>;
interface Radar { s: string; age: number; b: Level3Product; az: Int32Array; p1: number; l1: number; c1: number; s1: number; el: number; ce: number; h: number }
const R: Radar[] = []; const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1e6; }; const t0 = cpu();
for (const [s, f] of Object.entries(all)) {
  if (!f || f.N0B![2] > 720) continue; // older than 12 minutes: not drawn
  try {
    const load = (p: string) => parseLevel3(new Uint8Array(readFileSync(dir + "/" + f[p]![0])));
    const may = (p: string) => { try { return f[p] ? load(p) : null; } catch (err) { console.log(s, p, "damaged, goes on without:", String(err)); return null; } };
    const b = load("N0B"), h = may("N0H"), e = may("EET"), keep = h ? clean(b, h, e) : new Uint8Array(b.data.length).fill(1);
    for (let i = 0; i < keep.length; i++) if (!keep[i] || b.data[i]! < 76) b.data[i] = 0; // under 5 dBZ: nothing
    const el = b.elevation * D, p1 = b.lat * D;
    R.push({ s, age: f.N0B![2], b, az: azimuthIndex(b), p1, l1: b.lon * D, c1: Math.cos(p1), s1: Math.sin(p1), el, ce: Math.cos(el), h: b.heightM / 1000 });
  } catch (err) { console.log(s, String(err)); }
}
const t1 = cpu();
const dist = (r: Radar, lat: number, lon: number) => { const a = Math.sin((lat - r.p1) / 2) ** 2 + r.c1 * Math.cos(lat) * Math.sin((lon - r.l1) / 2) ** 2; return 2 * R_EARTH_KM * Math.asin(Math.sqrt(a)); };
const beam = (r: Radar, km: number) => (km > MAX ? Infinity : r.h + (KA * r.ce) / Math.cos(r.el + km / KA) - KA);
const W = 14000, H = 7000, S = 0.005, LAT0 = 55, LON0 = -130, B = 20, CW = W / B + 1, CH = H / B + 1; // edges of the grid
const own = new Int16Array(CW * CH).fill(-1), best = new Float32Array(CW * CH).fill(Infinity);
R.forEach((r, k) => { const la = r.p1 / D, lo = r.l1 / D, dla = MAX / 111, dlo = dla / Math.cos((Math.abs(la) + dla) * D);
  for (let j = Math.max(0, Math.floor((LAT0 - la - dla) / S / B)); j <= Math.min(CH - 1, Math.ceil((LAT0 - la + dla) / S / B)); j++) for (let i = Math.max(0, Math.floor((lo - dlo - LON0) / S / B)); i <= Math.min(CW - 1, Math.ceil((lo + dlo - LON0) / S / B)); i++) { const h = beam(r, dist(r, (LAT0 - j * B * S) * D, (LON0 + i * B * S) * D)); if (h < best[j * CW + i]!) { best[j * CW + i] = h; own[j * CW + i] = k; } } });
/** Level of radar r at a place: 0 = looked, nothing there; 255 = can't see. */
const level = (r: Radar, lat: number, lon: number, cl: number, sl: number) => {
  const dl = lon - r.l1, sh = Math.sin(dl / 2), sp = Math.sin((lat - r.p1) / 2), phi = (2 * R_EARTH_KM * Math.asin(Math.sqrt(sp * sp + r.c1 * cl * sh * sh))) / KA;
  const g = ((KA * Math.sin(phi)) / Math.cos(r.el + phi) / 0.25) | 0; if (g >= r.b.nGates) return 255;
  let t = (Math.atan2(Math.sin(dl) * cl, r.c1 * sl - r.s1 * cl * Math.cos(dl)) / D) * 10; if (t < 0) t += 3600;
  const q = r.az[t >= 3600 ? 0 : t | 0]!; return q < 0 ? 255 : r.b.data[q * r.b.nGates + g]!;
};
const near = (c: number[], lat: number, lon: number) => { let b = Infinity, w = -1; for (const k of c) if (k >= 0) { const h = beam(R[k]!, dist(R[k]!, lat, lon)); if (h < b) { b = h; w = k; } } return w; };
const out = new Uint8Array(W * H).fill(255), age = new Uint8Array((CW - 1) * (CH - 1)).fill(255);
for (let y = 0; y < H; y++) {
  const lat = (LAT0 - (y + 0.5) * S) * D, cl = Math.cos(lat), sl = Math.sin(lat), j = (y / B) | 0;
  for (let i = 0; i < W / B; i++) {
    const c = [own[j * CW + i]!, own[j * CW + i + 1]!, own[(j + 1) * CW + i]!, own[(j + 1) * CW + i + 1]!], same = c[0] === c[1] && c[1] === c[2] && c[2] === c[3];
    if (c[0]! >= 0 && y % B === 0) age[j * (CW - 1) + i] = Math.min(254, Math.round(R[c[0]!]!.age / 5));
    if (same && c[0]! < 0) continue;
    for (let x = i * B; x < (i + 1) * B; x++) { const lon = (LON0 + (x + 0.5) * S) * D, w = same ? c[0]! : near(c, lat, lon); if (w >= 0) out[y * W + x] = level(R[w]!, lat, lon, cl, sl); }
  }
}
writeFileSync(process.argv[3]!, out); writeFileSync(process.argv[3]! + ".age", age);
// exact values at the stations, from the radar's own 250 m gates: [level, age s, radar]
const P = JSON.parse(readFileSync(process.argv[4]!, "utf8")) as [string, number, number][], pts: Record<string, [number, number, string]> = {}, idx = R.map((_, k) => k);
for (const [id, la, lo] of P) { const lat = la * D, lon = lo * D, w = near(idx, lat, lon); if (w >= 0) pts[id] = [level(R[w]!, lat, lon, Math.cos(lat), Math.sin(lat)), R[w]!.age, R[w]!.s]; }
writeFileSync(process.argv[3]! + ".pts", JSON.stringify(pts));
console.log(R.length, "radars, processor s: decode+clean", (t1 - t0).toFixed(1), "join", (cpu() - t1).toFixed(1), "most memory MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0));
