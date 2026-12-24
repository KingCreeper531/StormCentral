// How likely is it that rain or snow reaches the ground under each piece of a scan? One radar's lowest tilt with its classes, correlation and storm tops -> 0..255 per 1 degree x 1 km.
// Discs of 1.2 to 30 km are taken as boxes of the same area; sums come from running totals, so the size of the box costs nothing.
import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
export const A = 360, K = 460, KA = (4 / 3) * R_EARTH_KM;
/** Trees as flat lists: feature (-1 = leaf), threshold or leaf value, left, right, 1 when a missing value goes left. */
export interface Forest { features: string[]; base: number; roots: number[]; f: number[]; t: number[]; l: number[]; r: number[]; m: number[] }
const R: Record<string, number> = { "1": 1.2, "4": 4, "12": 12, "30": 30 };
/** Running totals along range and around the circle (3 times round is never needed: at most half a turn is added on each side). */
class Sum {
  t = new Float64Array((2 * A + 1) * (K + 1));
  constructor(v: Float32Array) { const t = this.t, w = K + 1; for (let a = 0; a < 2 * A; a++) { let s = 0; const o = (a % A) * K, q = (a + 1) * w, p = a * w; for (let k = 0; k < K; k++) { s += v[o + k]!; t[q + k + 1] = t[p + k + 1]! + s; } } }
  box(a0: number, n: number, k0: number, k1: number) { const t = this.t, w = K + 1, p = a0 * w, q = (a0 + n) * w; return t[q + k1]! - t[p + k1]! - t[q + k0]! + t[p + k0]!; }
}
/** Mean of a value per 1 degree x 1 km. gate(k): which gates belong to ground km k. */
export function features(b: Level3Product, h: Level3Product | null, c: Level3Product | null, e: Level3Product | null, want: string[], only?: Uint8Array): Float32Array[] {
  const el = (b.elevation * Math.PI) / 180, slant = new Float64Array(K * 4 + 1); for (let i = 0; i <= K * 4; i++) { const p = i / 4 / KA; slant[i] = (KA * Math.sin(p)) / Math.cos(el + p); }
  const need = new Set(want.map((w) => w.replace(/_?(1|4|12|30)$/, ""))), P: Record<string, Float32Array> = {}, cell = (n: string) => (P[n] = new Float32Array(A * K));
  const lb = azimuthIndex(b), T = b.table, dz = new Float32Array(256); for (let i = 0; i < 256; i++) dz[i] = i < 2 ? -99 : T[i]!;
  const e0 = cell("e"), m0 = cell("m"), f0 = cell("f0"), f5 = cell("f5"), f15 = cell("f15"), f25 = cell("f25"), v0 = cell("v"), G = b.nGates;
  for (let a = 0; a < A; a++) for (const half of [2, 7]) { const q = lb[a * 10 + half]!; if (q < 0) continue; const o = q * G, w = a * K;
    for (let i = 0; i < K * 4; i++) { const g = (slant[i]! / 0.25 + 0.25) | 0; if (g >= G) break; const x = dz[b.data[o + g]!]!, j = w + (i >> 2); if (x > -90) e0[j]! += 0.125; m0[j]! += (x < -10 ? -10 : x) / 8; if (x >= 0) { f0[j]! += 0.125; if (x >= 5) { f5[j]! += 0.125; if (x >= 15) { f15[j]! += 0.125; if (x >= 25) f25[j]! += 0.125; } } } if (i % 4 === 2 && half === 2) v0[j] = x; } }
  if (h) { const lh = azimuthIndex(h), H = h.nGates, to = new Uint8Array(256); for (const [k, v] of [[10, 1], [20, 2], [30, 3], [40, 3], [50, 3], [60, 4], [70, 4], [80, 5], [90, 6], [100, 6], [110, 6], [120, 6]] as const) to[k] = v; const n = ["", "bio", "clu", "ice", "rain", "big", "hail"].map((x) => (x && need.has(x) ? cell(x) : null));
    for (let a = 0; a < A; a++) { const q = lh[a * 10 + 5]!; if (q < 0) continue; const o = q * H, w = a * K; for (let i = 0; i < K * 4; i++) { const g = (slant[i]! / 0.25 + 0.25) | 0; if (g >= H) break; const x = n[to[h.data[o + g]!]!]; if (x) x[w + (i >> 2)]! += 0.25; } } }
  let ok: Sum | null = null;
  if (c && (need.has("cc") || need.has("cch") || need.has("ccl"))) { const lc = azimuthIndex(c), C = c.nGates, n = cell("ccn"), x = cell("cc"), hi = cell("cch"), lo = cell("ccl");
    for (let a = 0; a < A; a++) for (const half of [2, 7]) { const q = lc[a * 10 + half]!; if (q < 0) continue; const o = q * C, w = a * K; for (let i = 0; i < K * 4; i++) { const g = (slant[i]! / 0.25 + 0.25) | 0; if (g >= C) break; const y = c.table[c.data[o + g]!]!; if (!(y > 0)) continue; const j = w + (i >> 2); n[j]! += 0.125; x[j]! += y / 8; if (y > 0.97) hi[j]! += 0.125; if (y < 0.85) lo[j]! += 0.125; } }
    ok = new Sum(n); }
  let kft: Float32Array | null = null;
  if (e) { const le = azimuthIndex(e); kft = cell("topm"); for (let a = 0; a < A; a++) { const q = le[a * 10 + 5]!; if (q < 0) continue; for (let k = 0; k < Math.min(K, e.nGates); k++) { const y = e.table[e.data[q * e.nGates + k]!]!; kft[a * K + k] = y > 0 ? y : 0; } } }
  const S: Record<string, Sum> = {}, out: Float32Array[] = [];
  for (const w of want) {
    const o = new Float32Array(A * K); out.push(o);
    if (w === "km") { for (let i = 0; i < o.length; i++) o[i] = (i % K) + 0.5; continue; }
    if (w === "v") { o.set(v0); continue; }
    const m = /^(.*?)_?(1|4|12|30)$/.exec(w)!, n = m[1]!, r = R[m[2]!]!, half = r * 0.886;
    if (n === "topx") { if (kft) biggest(kft, r, o); continue; }
    if (!P[n]) { o.fill(NaN); continue; }
    const s = (S[n] ??= new Sum(P[n]!)), cc = n.startsWith("cc");
    for (let k = 0; k < K; k++) { const k0 = Math.max(0, Math.round(k + 0.5 - half)), k1 = Math.min(K, Math.max(k0 + 1, Math.round(k + 0.5 + half))), na = Math.min(A - 1, Math.max(1, Math.round((2 * half) / ((k + 0.5) * Math.PI / 180)))), da = na >> 1, area = na * (k1 - k0);
      for (let a = 0; a < A; a++) { if (only && !only[a * K + k]) continue; const a0 = (a - da + A) % A, x = s.box(a0, na, k0, k1); if (cc) { const y = ok!.box(a0, na, k0, k1); o[a * K + k] = y > 1e-6 ? x / y : 0; } else o[a * K + k] = x / area; } }
  }
  return out;
}
/** Highest storm top in the box: along range first, then around. */
function biggest(v: Float32Array, r: number, o: Float32Array) {
  const row = new Float32Array(A * K), d = Math.max(0, Math.round(r * 0.886 - 0.5));
  for (let a = 0; a < A; a++) for (let k = 0; k < K; k++) { const x = v[a * K + k]!; if (x > 0) for (let j = Math.max(0, k - d); j <= Math.min(K - 1, k + d); j++) if (row[a * K + j]! < x) row[a * K + j] = x; }
  for (let k = 0; k < K; k++) { const da = Math.min(A / 2, Math.round((r * 0.886) / ((k + 0.5) * Math.PI / 180) - 0.5)); for (let a = 0; a < A; a++) { const x = row[a * K + k]!; if (x > 0) for (let j = -Math.max(0, da); j <= Math.max(0, da); j++) { const q = ((a + j + A) % A) * K + k; if (o[q]! < x) o[q] = x; } } }
}
/** Trees -> likelihood 0..1 per 1 degree x 1 km. Pieces without any echo within about 1 km are skipped: nothing is drawn there. */
export function likely(F: Forest, X: Float32Array[], some: Float32Array): Float32Array {
  const P = new Float32Array(A * K), { f, t, l, r, m } = F;
  for (let i = 0; i < P.length; i++) { if (!(some[i]! > 0)) continue; let s = F.base; for (const root of F.roots) { let n = root; while (f[n]! >= 0) { const x = X[f[n]!]![i]!; n = x <= t[n]! || (x !== x && m[n]) ? l[n]! : r[n]!; } s += t[n]!; } P[i] = 1 / (1 + Math.exp(-s)); }
  return P;
}
