/** Rotation tracks from the low velocity scans: the strongest turning (shear across the beam) at each place over the hour. node rot.mjs [ids] -> ../data/rot/<case>.<variant>.gz (u8, 0.0002 1/s a step, 0.005 deg) */
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3"; import { rotation } from "@/lib/stormy/kernels/rotation"; import { clockwise } from "@/lib/pro/nexrad/dealias"; import { azimuthIndex } from "@/lib/pro/nexrad/sweep"; import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"; import { gzipSync } from "node:zlib";
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const B = "https://unidata-nexrad-level3.s3.amazonaws.com/", C = JSON.parse(readFileSync("../data/cases.json", "utf8")), L = JSON.parse(readFileSync("../data/list_rot.json", "utf8")) as Record<string, Record<string, Record<string, string[]>>>; mkdirSync("../data/rot", { recursive: true });
const get = async (k: string) => { for (let i = 0; i < 3; i++) try { const r = await fetch(B + k, { signal: AbortSignal.timeout(30000) }); if (r.ok) return new Uint8Array(await r.arrayBuffer()); if (r.status === 404) return null; } catch { /* again */ } return null; };
const time = (k: string) => { const [y, m, d, h, i, s] = k.slice(-19).split("_").map(Number); return Date.UTC(y!, m! - 1, d!, h!, i!, s!); };
const VAR = ["raw", "sm3", "sm5", "sm9", "two"] as const, S = { files: 0, bytes: 0, parse: 0, shear: 0, map: 0 };
/** Shear with a patch about 2.5 km wide wherever that's possible: 1, 2 or 4 radials to each side. */
function shears(v: Level3Product, halves: number[]): Float32Array[] {
  const { prev, next, centre } = clockwise(v), u = new Float32Array(v.nRadials * v.nGates), tab = Float32Array.from(v.table, (x) => x / 1.943844); for (let i = 0; i < u.length; i++) u[i] = tab[v.data[i]!]!;
  const worth = Float64Array.from({ length: v.nGates }, (_, g) => (v.firstGateKm + g * v.gateKm < 5 ? NaN : 1));
  return rotation.run((s) => halves.map((h) => { const out = new Float32Array(u.length); s.nrot({ data: u, radials: v.nRadials, gates: v.nGates, next, prev }, centre, v.azWidth, v.firstGateKm, v.gateKm, h, worth, out); return out; }));
}
/** largest value within r cells, rows then columns */
function spread(a: Uint8Array, rows: number, cols: number, r: number): Uint8Array { const b = new Uint8Array(a.length), o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) if (a[i]) { const y = (i / cols) | 0, x = i - y * cols; for (let k = Math.max(0, x - r); k <= Math.min(cols - 1, x + r); k++) if (a[i]! > b[y * cols + k]!) b[y * cols + k] = a[i]!; } for (let i = 0; i < b.length; i++) if (b[i]) { const y = (i / cols) | 0, x = i - y * cols; for (let k = Math.max(0, y - r); k <= Math.min(rows - 1, y + r); k++) if (b[i]! > o[k * cols + x]!) o[k * cols + x] = b[i]!; } return o; }
for (const c of C) {
  if (c.kind !== "tornado" || (process.argv[2] && !process.argv[2].split(",").includes(c.id)) || existsSync(`../data/rot/${c.id}.raw.gz`)) continue; const [n, w, h, wd] = c.box as number[], st = 0.005, pad = 0.1, rows = Math.round((h! + 2 * pad) / st), cols = Math.round((wd! + 2 * pad) / st), sw = Object.fromEntries(VAR.map((k) => [k, new Uint8Array(rows * cols)])) as Record<(typeof VAR)[number], Uint8Array>;
  for (const [site, o] of Object.entries(L[c.id]!)) {
    let place: { km: Float32Array; az: Uint16Array } | null = null; const bt = o.N0B!.map((k) => [time(k), k] as const); let echo: { k: string; p: Level3Product } | null = null, one = new Uint8Array(rows * cols), before: Uint8Array | null = null;
    for (const [prod, list] of [["N0G", o.N0G!]] as const) for (const k of list) {
      const b = await get(k); if (!b) continue; const near = bt.reduce<readonly [number, string] | null>((a, x) => (!a || Math.abs(x[0] - time(k)) < Math.abs(a[0] - time(k)) ? x : a), null); if (!near) continue;
      try {
        if (echo?.k !== near[1]) { const e = await get(near[1]); if (!e) continue; echo = { k: near[1], p: parseLevel3(e) }; S.bytes += e.length; }
        let t = cpu(); const v = parseLevel3(b); S.parse += cpu() - t; S.files++; S.bytes += b.length; t = cpu(); const [s1, s2, s4] = shears(v, [1, 2, 4]) as [Float32Array, Float32Array, Float32Array]; S.shear += cpu() - t; t = cpu();
        if (!place) { const km = new Float32Array(rows * cols), az = new Uint16Array(rows * cols), R = Math.PI / 180, p1 = v.lat * R; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const la = (n! + pad - (y + 0.5) * st) * R, dl = (w! - pad + (x + 0.5) * st - v.lon) * R, X = Math.cos(la) * Math.sin(dl), Y = Math.cos(p1) * Math.sin(la) - Math.sin(p1) * Math.cos(la) * Math.cos(dl), q = Math.hypot(X, Y); km[y * cols + x] = 6371 * Math.asin(Math.min(1, q)); az[y * cols + x] = Math.floor((((Math.atan2(X, Y) / R + 360) % 360) * 10)) % 3600; } place = { km, az }; }
        const lv = azimuthIndex(v), le = azimuthIndex(echo.p), E = echo.p, mul = lv.length / 3600, mle = le.length / 3600; const wet = new Uint8Array(360 * 60); for (let r = 0; r < E.nRadials; r++) for (let g = 0; g < E.nGates && g < 960; g++) if (E.table[E.data[r * E.nGates + g]!]! >= 20) wet[(Math.floor(E.azStart[r]! + 0.25) % 360) * 60 + (g >> 4)] = 1; // 20 dBZ somewhere in 4 km x 1 degree
        for (let i = 0; i < rows * cols; i++) { const s = place.km[i]!; if (s < 5 || s > 160) continue; const a = place.az[i]!, r = lv[Math.floor(a * mul)]!; if (r < 0) continue; const g = Math.floor((s - v.firstGateKm) / v.gateKm); if (g < 0 || g >= v.nGates) continue; if (!wet[Math.floor(a / 10) * 60 + Math.min(59, Math.floor(s / 4))]) continue;
          const j = r * v.nGates + g, half = (1.25 / s / 0.00873) | 0, A = half <= 1 ? s1 : half <= 3 ? s2 : s4; const q = Math.min(255, Math.round(A[j]! * 2500)); if (q > sw.raw[i]!) sw.raw[i] = q;
          let m3 = 0, m5 = 0, m9 = 0; if (g > 3 && g < v.nGates - 4) { for (let d = -4; d <= 4; d++) { const x = A[j + d]!; m9 += x; if (d >= -2 && d <= 2) m5 += x; if (d >= -1 && d <= 1) m3 += x; } } const q3 = Math.max(0, Math.min(255, Math.round(m3 * 833.3))), q5 = Math.max(0, Math.min(255, Math.round(m5 * 500))), q9 = Math.max(0, Math.min(255, Math.round(m9 * 277.8))); if (q3 > sw.sm3[i]!) sw.sm3[i] = q3; if (q5 > sw.sm5[i]!) sw.sm5[i] = q5; if (q9 > sw.sm9[i]!) sw.sm9[i] = q9; one[i] = q5; }
        // persistence: strong now and strong within about 2.5 km on this radar's scan before
        const wide1 = spread(one, rows, cols, 5); if (before) for (let i = 0; i < one.length; i++) { const q = Math.min(one[i]!, before[i]!); if (q > sw.two[i]!) sw.two[i] = q; } before = wide1; one = new Uint8Array(rows * cols);
        S.map += cpu() - t;
      } catch (e) { console.log(k, String(e).slice(0, 80)); }
    }
  }
  for (const k of VAR) writeFileSync(`../data/rot/${c.id}.${k}.gz`, gzipSync(sw[k])); console.log(c.id, VAR.map((k) => sw[k].reduce((m, x) => Math.max(m, x), 0) / 2500), JSON.stringify(S, (_, x) => (typeof x === "number" ? Math.round(x) : x)));
}
