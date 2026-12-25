// Storms near reports, before and after farms and melting, by several rules. node mel.mjs <looks dir> <tables|-> <out.json>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { readGrib } from "../../mosaic-link/grib";
import { askForecast } from "../../mosaic-link/forecast";
import { judge, QUARTERS, type Model } from "../../mosaic-link/rain";
import { readTable } from "../../mosaic-link/tables";
import { withoutFarms } from "../../mosaic-link/farms";
import { VARIANTS } from "./melvar";
const [, , dir, tab, out] = process.argv as string[]; const M = "/tmp/claude-0/s/128468540686/scratchpad/hid/mosaic/model.json", model = JSON.parse(readFileSync(M, "utf8")) as Model;
const L = JSON.parse(readFileSync(dir + "/looks.json", "utf8")) as any[], D = Math.PI / 180; let zero: { f: string; v: Uint8Array } | null = null; const R: any[] = [];
const load = (k?: string): Level3Product | null => { try { return k ? parseLevel3(new Uint8Array(readFileSync(`${dir}/${k}`))) : null; } catch { return null; } };
L.sort((a, b) => (a.zero < b.zero ? -1 : 1));
for (const q of L) try {
  if (zero?.f !== q.zero) zero = { f: q.zero, v: Uint8Array.from(readGrib(readFileSync(q.zero)).values, (m) => (m >= 0 && m < 20000 ? Math.min(254, Math.round(m / 25)) : 255)) };
  const scan = load(q.N0B)!, up = load(q.N1B), t = tab === "-" ? readTable(new Uint8Array(1260000)) : readTable(readFileSync(`${tab}/${q.id.slice(1)}.bin`));
  const j = judge({ scan, classes: load(q.N0H), alike: load(q.N0C), tops: load(q.EET), above: up, aboveClasses: load(q.N1H) }, [null, up, null, null, null], t, null, model), x = j.evidence;
  askForecast({ zero: zero!.v }, scan.lat, scan.lon, new Uint8Array(x.high!.length).fill(1), x);
  const farm = Float32Array.from(withoutFarms(j)), at: number[] = [], km2: number[] = []; const y0 = (q.lat - scan.lat) * 111.2, x0 = (q.lon - scan.lon) * 111.2 * Math.cos(((q.lat + scan.lat) / 2) * D);
  for (let d = 0; d < 720; d++) for (let k = 0; k < QUARTERS; k++) { const r = (k + .5) / 4, a = (d + .5) / 2 * D; if (Math.hypot(r * Math.sin(a) - x0, r * Math.cos(a) - y0) <= 12) { at.push(d * QUARTERS + k); km2.push(.25 * r * .5 * D); } }
  const of = (v: Float32Array) => { let p = -99, w = -1, s = 0; at.forEach((i, n) => { if (v[i]! > p) { p = v[i]!; w = i; } if (v[i]! >= 45) s += km2[n]!; }); return { p: +p.toFixed(1), a: +s.toFixed(1), w }; };
  const o: any = { lat: q.lat, lon: q.lon, id: q.id, time: q.time, km: Math.round(Math.hypot(x0, y0)), them: q.them, before: of(j.dbz), farm: of(farm), v: {} };
  for (const [n, f] of Object.entries(VARIANTS)) o.v[n] = of(f(Float32Array.from(farm), j));
  { const w = o.before.w, d = Math.floor(w / QUARTERS), k = Math.floor((w % QUARTERS) / 4), i = (d >> 1) * (QUARTERS / 4) + k; let u = -99; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) u = Math.max(u, x.m1Up?.[(((d >> 1) + a + 360) % 360) * (QUARTERS / 4) + k + b] ?? -99); const z = x.zero![i]!; o.at = { over: +(x.high![i]! - z).toFixed(2), zero: z, cc: +(x.cc4?.[i] ?? 0).toFixed(3), top: x.topx4?.[i], up: +u.toFixed(1), upOver: up ? +(x.high![i]! - z + (k + .5) * Math.tan((up.elevation - scan.elevation) * D)).toFixed(2) : null, beam: x.beam![i] }; }
  { const last = Object.values(VARIANTS)[0]!(Float32Array.from(farm), j), f = new Float32Array(at.length * 5); at.forEach((i, n) => { const r = (i % QUARTERS + .5) / 4, b = (Math.floor(i / QUARTERS) + .5) / 2 * D, la = scan.lat + r * Math.cos(b) / 111.2; f.set([la, scan.lon + r * Math.sin(b) / 111.2 / Math.cos(((la + scan.lat) / 2) * D), km2[n]!, j.dbz[i]!, last[i]!], n * 5); }); mkdirSync(out + ".cells", { recursive: true }); writeFileSync(`${out}.cells/${q.id}_${q.time.replace(/:/g, "")}_${q.lat}_${q.lon}`, new Uint8Array(f.buffer)); }
  R.push(o);
} catch (e) { console.log(q.id, q.time, String(e).slice(0, 200)); }
writeFileSync(out!, JSON.stringify(R)); const B = R.filter((r) => r.before.p >= 40), sum = (f: (r: any) => number) => B.reduce((m, r) => m + f(r), 0);
console.log(B.length, "looks; area 45+", sum((r) => r.before.a).toFixed(0), "| farms keep", ((100 * sum((r) => r.farm.a)) / sum((r) => r.before.a)).toFixed(2), "% | >3 weaker by farms", B.filter((r) => r.before.p - r.farm.p > 3).length);
for (const n of Object.keys(VARIANTS)) { const l = (r: any) => r.before.p - r.v[n].p; console.log(n.padEnd(12), "kept", ((100 * sum((r) => r.v[n].a)) / sum((r) => r.before.a)).toFixed(2), "%  >3:", B.filter((r) => l(r) > 3).length, " >5:", B.filter((r) => l(r) > 5).length, " lost a third:", B.filter((r) => r.before.a >= 10 && r.v[n].a < (r.before.a * 2) / 3).length); }
