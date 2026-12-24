// A storm before and after evening out. node tor.mjs l2 <file> | l3 <raw dir> <KXXX> <tables> <model>  then <out> <lat> <lon> <half height deg>
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseLevel2 } from "@/lib/pro/nexrad/level2";
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, polarOf, slantRange } from "@/lib/pro/nexrad/sweep";
import { evenOut } from "../../mosaic-link/smooth";
import { withoutFarms } from "../../mosaic-link/farms";
import { judge, QUARTERS, type Model } from "../../mosaic-link/rain";
import { readTable } from "../../mosaic-link/tables";
const a = process.argv.slice(2); let raw: Float32Array, V: Record<string, Float32Array>, site: { lat: number; lon: number };
const ground = (s: any) => { const at = azimuthIndex(s), o = new Float32Array(720 * QUARTERS).fill(-99); for (let d = 0; d < 720; d++) { const r = at[d * 5 + 2]!; if (r < 0) continue; for (let q = 0; q < QUARTERS; q++) { const g = Math.floor((slantRange((q + 0.5) / 4, s.elevation) - s.firstGateKm) / s.gateKm + 0.5); if (g >= 0 && g < s.nGates) { const v = s.table[s.data[r * s.nGates + g]!]!; if (v === v) o[d * QUARTERS + q] = v; } } } return o; };
if (a[0] === "l2") { let f = new Uint8Array(readFileSync(a[1]!)); if (f[0] === 0x1f) f = new Uint8Array(gunzipSync(f)); const r = parseLevel2(f, "REF", 0.5); site = r.sweep; raw = ground(r.sweep); console.log("elevation", r.sweep.elevation, new Date(r.sweep.time).toISOString()); const some = raw.map((v) => (v >= 5 ? v : -99)); V = { before: some, after: evenOut(some) }; a.splice(0, 2); }
else { const [, dir, id, tab, m] = a as string[], f = JSON.parse(readFileSync(dir + "/list.json", "utf8")).radars[id!]; const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(`${dir}/${f[p]}`))) : null; } catch { return null; } }; const scan = load("N0B")!, up = load("N1B"); site = scan; raw = ground(scan);
  const j = judge({ scan, classes: load("N0H"), alike: load("N0C"), tops: load("EET"), above: up, aboveClasses: load("N1H") }, [load("NAB"), up, load("NBB"), load("N2B"), load("N3B")], readTable(readFileSync(`${tab}/${id!.slice(1)}.bin`)), null, JSON.parse(readFileSync(m!, "utf8")) as Model); const farm = withoutFarms(j); console.log(f.N0B); V = { before: j.dbz, farms: farm, after: evenOut(farm) }; a.splice(0, 5); }
V.raw = raw; const [out, la0, lo0, h] = [a[0]!, +a[1]!, +a[2]!, +a[3]!], S = 0.0025, n = Math.round((2 * h) / S), w = Math.round(n / Math.cos((la0 * Math.PI) / 180));
let most = 0, off = 0; const B = V.before!, A = V.after!; let c0 = 0, c1 = 0; for (let i = 0; i < B.length; i++) { const k = (i % QUARTERS) + 0.5; if (B[i]! >= 40) { most = Math.max(most, Math.abs(A[i]! - B[i]!)); off++; } if (B[i]! >= 45) c0 += k; if (A[i]! >= 45) c1 += k; } console.log("gates of 40+", off, "largest change dB", most.toFixed(2), "| area of 45+ after / before", (c1 / c0).toFixed(4));
for (const [k, v] of Object.entries(V)) { const o = new Float32Array(n * w); for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) { const p = polarOf(site, la0 + h - (y + 0.5) * S, lo0 + (x + 0.5 - w / 2) * S), q = Math.floor(p.km * 4); o[y * w + x] = q < QUARTERS ? v[(Math.floor(p.az * 2) % 720) * QUARTERS + q]! : NaN; } writeFileSync(`${out}.${k}.f32`, Buffer.from(o.buffer)); }
writeFileSync(out + ".json", JSON.stringify({ n, w, la0, lo0, h }));
