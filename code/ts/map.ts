// The whole map of one moment through the server's own code. node map.mjs <raw> <tables> <model.json> <out prefix> <points.json|-> <variants,comma> [grid: variants to draw on NOAA's 0.01 degree cells]
// variants: v1 | v2 (rain.ts as it is) | plain (no farm rule, no smoothing) | farm (farm rule only) ; "+still" = not moved
import { readFileSync, writeFileSync } from "node:fs";
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { slantRange, R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import { HIDDEN, type Piece } from "@/lib/radar/joined";
import { borderOf, movedKm, SOFT_KM, TELLS_CELL, tellsOf } from "@/lib/radar/joined-view";
import { readGrib } from "../../mosaic-link/grib";
import { planesOf } from "../../mosaic-link/forecast";
import { judge, type Model } from "../../mosaic-link/rain";
import { readTable } from "../../mosaic-link/tables";
import { evenOut } from "../../mosaic-link/smooth";
import { withoutFarms } from "../../mosaic-link/farms";
import { withoutShine } from "../../mosaic-link/melting";
import { clean, movedTops } from "../../mosaic-link/clean";
import { sees } from "../../mosaic-link/hidden";
import { agreed, motion, type Motion } from "../../mosaic-link/motion";
import { cut, cutJudged, gatesWithin } from "../../mosaic-link/pack";
import { ownArea } from "../../mosaic-link/area";
const [, , dir, tab, modelFile, out, pts, vars, grids] = process.argv as string[];
const L = JSON.parse(readFileSync(dir + "/list.json", "utf8")), T = Date.parse(L.time);
const model = JSON.parse(readFileSync(modelFile!, "utf8")) as Model;
const field = (q: number) => Object.fromEntries(["rain", "column", "low", "zero"].map((k) => [k, readGrib(readFileSync(k === "zero" ? `${dir}/hrrr_zero2` : `${dir}/hrrr_${k}${q}`)).values])) as any;
const planes = L.hrrr ? ((a, b) => planesOf((k) => a[k], (k) => b[k], L.hrrr.w))(field(0), field(1)) : null;
const V = vars!.split(","), base = [...new Set(V.map((v) => v.split("+")[0]!))];
const S = NEXRAD_SITES.filter(([i]) => L.radars[i]).map(([id, , , lat, lon, h]) => ({ id: id.slice(1), lat, lon, heightM: h }));
const time = (k: string) => { const [y, mo, d, h, mi, s] = k.split("_").slice(-6).map(Number); return Date.UTC(y!, mo! - 1, d, h, mi, s); };
interface R { s: (typeof S)[0]; p: Record<string, Piece>; own: Motion | null }
const all: R[] = []; const cpu: Record<string, number> = {};
const timed = <T,>(n: string, f: () => T): T => { const c = process.cpuUsage(); const r = f(); const d = process.cpuUsage(c); cpu[n] = (cpu[n] ?? 0) + (d.user + d.system) / 1e3; return r; };
for (const s of S) {
  const f = L.radars["K" + s.id];
  const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(`${dir}/${f[p]}`))) : null; } catch { return null; } };
  try {
    const scan = timed("read", () => load("N0B")); if (!scan) continue;
    const classes = load("N0H"), tops = load("EET"), at = { site: s.id, time: time(f.N0B), area: 1 }, area = ownArea(s, S), end = gatesWithin(scan, area), hid = sees(s.id), far = end.reduce((a, b) => Math.max(a, b), 0);
    const r: R = { s, p: {}, own: null };
    const old = load("N0B-"); let before: Piece | null = null;
    if (old) { const e = gatesWithin(old, area); before = cut({ ...at, time: time(f["N0B-"]) }, old, clean(old, load("N0H-"), tops, e.reduce((a, b) => Math.max(a, b), 0)), e, hid, true); }
    if (base.includes("v1") || !base.length) r.p.v1 = cut(at, scan, clean(scan, classes, tops, far), end, hid, true);
    if (base.some((b) => b !== "v1")) {
      const up = load("N1B"), t = readTable(readFileSync(`${tab}/${s.id}.bin`)), look = { scan, classes, alike: load("N0C"), tops, above: up, aboveClasses: load("N1H") }, hi = [load("NAB"), up, load("NBB"), load("N2B"), load("N3B")];
      const j = timed("judge", () => judge(look, hi, t, planes, model));
      const farm = Float32Array.from(timed("farm", () => withoutFarms(j))), old = evenOut(farm), dim = timed("melting", () => withoutShine(Float32Array.from(farm), j)), v2 = timed("smooth", () => evenOut(dim));
      const W: Record<string, Float32Array> = { plain: j.dbz, farm, v2, old };
      for (const b of base) { const q = /^s(\d+)(l?)$/.exec(b); if (q) W[b] = evenOut(farm, +q[1]!, !!q[2]); }
      for (const b of base) if (W[b]) r.p[b] = timed("cut", () => cutJudged(at, scan, W[b]!, area));
    }
    const first = r.p.v2 ?? r.p.plain ?? Object.values(r.p)[0]!; r.own = before && timed("motion", () => motion(before!, first)); all.push(r);
  } catch (e) { console.log(s.id, String(e)); }
}
const D = Math.PI / 180, km = (a: R["s"], b: R["s"]) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * D));
for (const r of all) { const near = all.filter((o) => o !== r && km(o.s, r.s) < 6).sort((a, b) => km(a.s, r.s) - km(b.s, r.s)).map((o) => o.own).filter((m): m is Motion => !!m).slice(0, 4); const m = agreed(r.own, near); for (const p of Object.values(r.p)) p.motion = m; }
/** Goes over places (rows of lat, lon in radians) near a radar; tells the level that is drawn there. */
function reader(p: Piece, s: R["s"], still: boolean) {
  const b = borderOf(p), tl = tellsOf(p), mv = still ? { east: 0, north: 0 } : movedKm(p, T), s1 = Math.sin(s.lat * D), c1 = Math.cos(s.lat * D), l1 = s.lon * D, n = p.nRadials, first = p.azimuths[0]! / 10;
  const wide = Float32Array.from({ length: 36 }, (_, d) => { let m = 0; for (let q = 0; q < n; q++) { const x = (q * 360) / n + first, y = Math.abs((((x - d * 10 - 5) % 360) + 540) % 360 - 180); if (y < 12) m = Math.max(m, b.km[q]!); } return m + 8; });
  return (lat: number, lon: number, sl: number, cl: number): [number, number] | null => {
    const fx = (lon - l1) * c1, fy = lat - s.lat * D, f2 = (fx * fx + fy * fy) * 40589641; if (f2 > 240 * 240) return null; { const w = wide[Math.floor((((Math.atan2(fx, fy) / D) + 360) % 360) / 10) % 36]!; if (f2 > w * w) return null; }
    const dl = lon - l1, sh = Math.sin(dl / 2), sp = Math.sin((lat - s.lat * D) / 2), k = 2 * R_EARTH_KM * Math.asin(Math.sqrt(sp * sp + c1 * cl * sh * sh)); if (k > 232) return null;
    let az = Math.atan2(Math.sin(dl) * cl, c1 * sl - s1 * cl * Math.cos(dl)); let q = Math.floor(((((az / D - first) % 360) + 360) % 360) * (n / 360)) % n;
    const inside = (b.km[q]! - k) * b.slope[q]!; if (inside < -SOFT_KM / 2) return null;
    const x = k * Math.sin(az) - mv.east, y = k * Math.cos(az) - mv.north, kk = Math.hypot(x, y); az = Math.atan2(x, y); q = Math.floor(((((az / D - first) % 360) + 360) % 360) * (n / 360)) % n;
    const g = Math.floor((slantRange(kk, p.elevation) - p.firstGateKm) / p.gateKm + 0.5); if (g < 0 || g >= p.ends[q]!) return null;
    const v = p.data[q * p.nGates + g]!; if (v === HIDDEN || (v < 66 && Math.max(0, (2 * tl.share[Math.floor(q / TELLS_CELL.radials) * tl.gates + Math.floor(g / TELLS_CELL.gates)]!) / 255 - 1) ** 2 < 0.25)) return null; return [inside, v < 66 ? 0 : v];
  };
}
if (pts !== "-") {
  const P = JSON.parse(readFileSync(pts!, "utf8")) as [number, number][]; const O = new Uint8Array(P.length * V.length).fill(255);
  V.forEach((v, c) => { const [b, still] = v.split("+"); const best = new Float32Array(P.length).fill(-9e9); for (const r of all) { const p = r.p[b!]; if (!p) continue; const rd = reader(p, r.s, still === "still"); P.forEach(([la, lo], i) => { if (Math.abs(la - r.s.lat) > 2.2) return; const q = rd(la * D, lo * D, Math.sin(la * D), Math.cos(la * D)); if (q && q[0] > best[i]!) { best[i] = q[0]; O[i * V.length + c] = q[1] === 0 ? 0 : q[1]; } }); } });
  writeFileSync(out + ".st", O);
}
for (const v of grids ? grids.split(",") : []) {
  const [b, still] = v.split("+"), W = 7000, H = 3500, G = new Uint8Array(W * H).fill(255), best = new Float32Array(W * H).fill(-9e9);
  for (const r of all) { const p = r.p[b!]; if (!p) continue; const rd = reader(p, r.s, still === "still"), dla = 2.1, dlo = 2.1 / Math.cos((Math.abs(r.s.lat) + 2) * D);
    for (let y = Math.max(0, Math.floor((54.995 - r.s.lat - dla) * 100)); y < Math.min(H, (54.995 - r.s.lat + dla) * 100); y++) { const la = (54.995 - y / 100) * D, sl = Math.sin(la), cl = Math.cos(la); for (let x = Math.max(0, Math.floor((r.s.lon - dlo + 129.995) * 100)); x < Math.min(W, (r.s.lon + dlo + 129.995) * 100); x++) { const q = rd(la, (x / 100 - 129.995) * D, sl, cl), i = y * W + x; if (q && q[0] > best[i]!) { best[i] = q[0]; G[i] = q[1]; } } } }
  writeFileSync(`${out}.${v}.grid`, G);
}
writeFileSync(out + ".json", JSON.stringify({ V, radars: Object.fromEntries(all.map((r) => [r.s.id, { age: (T - time(L.radars["K" + r.s.id].N0B)) / 1e3, motion: r.own }])) }));
console.log(L.id, all.length, "radars; ms a scan:", Object.fromEntries(Object.entries(cpu).map(([k, v]) => [k, +(v / all.length).toFixed(0)])), "MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0));
