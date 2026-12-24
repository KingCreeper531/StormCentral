// One moment through the server's own code: every radar's evidence at the stations and at places in clear dry weather.
// node points.mjs <raw folder> <points.json> <tables> <out prefix>
import { readFileSync, writeFileSync } from "node:fs";
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import { polarOf } from "@/lib/pro/nexrad/sweep";
import { readGrib } from "../../mosaic-link/grib";
import { planesOf } from "../../mosaic-link/forecast";
import { judge, beamHeight, type Model } from "../../mosaic-link/rain";
import { KMS, type Forest } from "../../mosaic-link/likely";
import { readTable } from "../../mosaic-link/tables";
const [, , dir, pts, tab, out] = process.argv as string[];
const L = JSON.parse(readFileSync(dir + "/list.json", "utf8"));
const P: [number, number][] = JSON.parse(readFileSync(pts!, "utf8"));
const none: Forest = { features: [], base: 9, roots: [], f: [], t: [], l: [], r: [], m: [], from: 0, lift: new Array(2001).fill(-99) };
const model: Model = { withForecast: none, without: none };
const field = (q: number) => Object.fromEntries(["rain", "column", "low"].map((k) => [k, readGrib(readFileSync(`${dir}/hrrr_${k}${q}`)).values])) as any;
const planes = L.hrrr ? ((a, b) => planesOf((k) => a[k], (k) => b[k], L.hrrr.w))(field(0), field(1)) : null;
const S = NEXRAD_SITES.filter(([i]) => L.radars[i]).map(([id, , , lat, lon, h]) => ({ id, lat, lon, h }));
const own = P.map(([la, lo]) => { let b = -1, bh = 99; S.forEach((s, i) => { const { km } = polarOf(s, la, lo); if (km > 214) return; const h = beamHeight(s.h, 0.5, km); if (h < bh) { bh = h; b = i; } }); return b; });
const names: string[] = []; const rows: Float32Array[] = P.map(() => new Float32Array(0)); const W = 80;
const M = new Float32Array(P.length * W).fill(NaN);
const put = (r: number, n: string, v: number) => { let c = names.indexOf(n); if (c < 0) { c = names.length; names.push(n); } M[r * W + c] = v; };
let ms = 0;
S.forEach((s, i) => {
  const mine = own.flatMap((o, k) => (o === i ? [k] : [])); if (!mine.length) return;
  const f = L.radars[s.id]; const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(`${dir}/${f[p]}`))) : null; } catch (e) { console.log(s.id, p, String(e)); return null; } };
  const scan = load("N0B"); if (!scan) return; let t; try { t = readTable(readFileSync(`${tab}/${s.id.slice(1)}.bin`)); } catch (e) { console.log(s.id, String(e)); return; }
  const c0 = process.cpuUsage(); const up = load("N1B");
  const j = judge({ scan, classes: load("N0H"), alike: load("N0C"), tops: load("EET"), above: up, aboveClasses: load("N1H") }, [load("NAB"), up, load("NBB"), load("N2B"), load("N3B")], t, planes, model);
  const c = process.cpuUsage(c0); ms += (c.user + c.system) / 1e3;
  for (const k of mine) { const { km, az } = polarOf(s, P[k]![0], P[k]![1]); if (km >= KMS) continue; const a = Math.floor(az) % 360, q = a * KMS + Math.floor(km);
    for (const [n, v] of Object.entries(j.evidence)) put(k, n, v[q]!); put(k, "radar", i); put(k, "age", f.age);
    put(k, "raw", j.dbz[(Math.floor(az * 2) % 720) * KMS * 4 + Math.floor(km * 4)]!); }
});
writeFileSync(out + ".f32", Buffer.from(M.buffer)); writeFileSync(out + ".json", JSON.stringify({ names, W, n: P.length }));
console.log(L.id, S.length, "radars", names.length, "columns", (ms / S.length).toFixed(0), "ms each, memory", (process.resourceUsage().maxRSS / 1e3).toFixed(0));
