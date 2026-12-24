// node cost.mjs <folder with list.json> <forest.json> [stations.json out.json] : time per part, over all radars of one moment
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { features, likely, A, K, type Forest } from "./likely";
import { readFileSync, writeFileSync } from "node:fs";
const dir = process.argv[2]!, F = JSON.parse(readFileSync(process.argv[3]!, "utf8")) as Forest, all = JSON.parse(readFileSync(dir + "/list.json", "utf8")) as Record<string, Record<string, string>>;
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1e3; }, T = { decode: 0, features: 0, trees: 0, draw: 0 }; let n = 0, drawn = 0;
const pts = process.argv[4] ? (JSON.parse(readFileSync(process.argv[4], "utf8")) as Record<string, [number, number, number][]>) : null, res: [number, number][] = [];
const want = F.features.includes("e1") ? F.features : [...F.features, "e1"];
for (const [s, f] of Object.entries(all)) {
  try {
    let t = cpu(); const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(dir + "/" + f[p]))) : null; } catch { return null; } };
    const b = load("N0B"); if (!b) continue; const h = load("N0H"), c = load("N0C"), e = load("EET"); let u = cpu(); T.decode += u - t; t = u;
    const X = features(b, h, c, e, want); u = cpu(); T.features += u - t; t = u;
    const P = likely(F, X, X[want.indexOf("e1")]!); u = cpu(); T.trees += u - t; t = u;
    const G = b.nGates, p0 = 0.95; for (let r = 0; r < b.nRadials; r++) { const a = Math.floor(b.azStart[r]! + b.azWidth[r]! / 2) % A, o = r * G, w = a * K; for (let g = 0; g < G; g++) { const q = w + (g >> 2); if (P[q]! < p0) b.data[o + g] = 0; else if (b.data[o + g]! < 76) b.data[o + g] = 76; if (b.data[o + g]) drawn++; } }
    T.draw += cpu() - t; n++;
    for (const [i, km, az] of pts?.[s] ?? []) res.push([i, P[(Math.floor(az) % A) * K + Math.min(K - 1, Math.floor(km))]!]);
  } catch (err) { console.log(s, String(err)); }
}
if (process.argv[5]) writeFileSync(process.argv[5], JSON.stringify(res));
console.log(n, "radars; ms per scan:", Object.fromEntries(Object.entries(T).map(([k, v]) => [k, +(v / n).toFixed(1)])), "all", ((T.decode + T.features + T.trees + T.draw) / n).toFixed(1), "| most memory MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0), "| gates drawn", drawn);
