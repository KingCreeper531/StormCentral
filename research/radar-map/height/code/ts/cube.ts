/** The 3D map for a piece of the country, in plain code: every radar's beams to heights every 500 m, joined, and what's worked out from them. */
import { KE, type Pack } from "./pack";
export const K = 40, DZ = 0.5; // heights 0.5, 1 ... 20 km above the sea
export interface Env { rows: number; cols: number; lat0: number; lon0: number; step: number; zero: Float32Array; m20: Float32Array }
export interface Rule { join: "mean" | "max" | "near"; L: number; none: number; reach: number; least: number; tau?: number; /** dB a km to take off above the highest beam near the radar (undefined: nothing is guessed there) */ fill?: number }
export const RULE: Rule = { join: "mean", L: 100, none: 0, reach: 250, least: 5 };
export interface Box { north: number; west: number; step: number; rows: number; cols: number }
export interface Products { comp: Uint8Array; top18: Uint8Array; top30: Uint8Array; top50: Uint8Array; top60: Uint8Array; shi: Float32Array; vil: Uint8Array; cells: number; pairs: number }
/** Per radar: for each distance over the ground, which two tilts lie around each height, and how far between them. */
export interface Tables { n: number; low: Int8Array; part: Float32Array; gate: Int16Array; column: Uint8Array; wgt: Float32Array }
export function tables(p: Pack, rule: Rule): Tables {
  const T = p.el.length, n = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), low = new Int8Array(n * K).fill(-1), part = new Float32Array(n * K), gate = new Int16Array(n * T).fill(-1), wgt = new Float32Array(n); const hs = new Float64Array(T);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * p.dr, f = s / KE; wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) { const e = (p.el[t]! * Math.PI) / 180, r = (KE * Math.sin(f)) / Math.cos(e + f); hs[t] = (KE * Math.cos(e)) / Math.cos(e + f) - KE + p.h; const g = Math.floor(r / p.dr); if (g < p.gates[t]!) gate[i * T + t] = g; }
    const half = (s * 0.5 * Math.PI) / 180;
    for (let k = 0; k < K; k++) { const z = (k + 1) * DZ; if (rule.fill !== undefined && s < 45 && z > hs[T - 1]! + half && gate[i * T + T - 1]! >= 0) { low[i * K + k] = 64 + T - 1; part[i * K + k] = rule.fill * (z - hs[T - 1]!); continue; } if (z < hs[0]! - half || z > hs[T - 1]! + half) continue; let t = 0; while (t < T - 1 && hs[t + 1]! <= z) t++; if (gate[i * T + t]! < 0) continue; low[i * K + k] = t; part[i * K + k] = z <= hs[0]! || t === T - 1 || gate[i * T + t + 1]! < 0 ? 0 : (z - hs[t]!) / (hs[t + 1]! - hs[t]!); }
  }
  // The strongest level above each spot, by whole degrees: tells quickly where there's nothing to do.
  const column = new Uint8Array(360 * n);
  for (let t = 0; t < T; t++) { const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t]!; for (let a = 0; a < 360; a++) for (let i = 0; i < n; i++) { const g = gate[i * T + t]!; if (g < 0) continue; for (let q = 0; q < two; q++) { const x = p.data[p.off[t]! + (a * two + q) * ng + g]!; if (x > column[a * n + i]!) column[a * n + i] = x; } } }
  return { n, low, part, gate, column, wgt };
}
const VAL = new Float32Array(256);
export function block(box: Box, radars: { p: Pack; t: Tables; age?: number }[], env: Env, rule: Rule): Products {
  const N = box.rows * box.cols, out: Products = { comp: new Uint8Array(N), top18: new Uint8Array(N), top30: new Uint8Array(N), top50: new Uint8Array(N), top60: new Uint8Array(N), shi: new Float32Array(N), vil: new Uint8Array(N), cells: 0, pairs: 0 };
  const M = radars.length; if (!M) return out;
  VAL[0] = VAL[1] = rule.none; for (let i = 2; i < 256; i++) VAL[i] = Math.max(rule.none, i / 2 - 33);
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, least = 66 + 2 * rule.least;
  for (let m = 0; m < M; m++) {
    const { p, t } = radars[m]!, s1 = Math.sin(p.lat * R), c1 = Math.cos(p.lat * R), sl = new Float64Array(box.cols), cl = new Float64Array(box.cols);
    for (let x = 0; x < box.cols; x++) { const d = (box.west + (x + 0.5) * box.step - p.lon) * R; sl[x] = Math.sin(d); cl[x] = Math.cos(d); }
    for (let y = 0; y < box.rows; y++) {
      const la = (box.north - (y + 0.5) * box.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, b = s1 * c2;
      for (let x = 0; x < box.cols; x++) {
        const X = c2 * sl[x]!, Y = a - b * cl[x]!, q = X * X + Y * Y, i = ((6371 * Math.sqrt(q) * (1 + q / 6)) / p.dr) | 0, c = m * N + y * box.cols + x;
        if (i >= t.n) { dist[c] = -1; continue; }
        let h = (Math.atan2(X, Y) / R) * 2; if (h < 0) h += 720; let d = h | 0; if (d > 719) d = 719;
        dist[c] = i; dir[c] = d; if (t.column[(d >> 1) * t.n + i]! >= least) wet[y * box.cols + x] = 1;
      }
    }
  }
  const late = Float64Array.from(radars, (r) => (rule.tau ? Math.exp(-(((r.age ?? 0) / rule.tau) ** 2)) + 1e-6 : 1));
  let soft = false; const sum = new Float64Array(K), wt = new Float64Array(K), col = new Float64Array(K + 1), join = rule.join;
  for (let y = 0; y < box.rows; y++) for (let x = 0; x < box.cols; x++) {
    const c = y * box.cols + x; if (!wet[c]) continue; out.cells++; sum.fill(0); wt.fill(0); soft = false;
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c]!; if (i < 0) continue; out.pairs++;
      const { p, t } = radars[m]!, T = p.el.length, d = dir[m * N + c]!, w = t.wgt[i]! * late[m]!, D = p.data; let was = -1, v0 = 0, v1 = 0;
      for (let k = 0, e = i * K; k < K; k++, e++) {
        let lo = t.low[e]!; if (lo < 0) continue; if (lo >= 64) { lo -= 64; if (wt[k]! > 1e-3) continue; const v = VAL[D[p.off[lo]! + (p.rows[lo] === 720 ? d : d >> 1) * p.gates[lo]! + t.gate[i * T + lo]!]!]! - t.part[e]!; if (!wt[k] || v > sum[k]! / wt[k]!) { sum[k] = v * 1e-9; wt[k] = 1e-9; soft = true; } continue; }
        if (lo !== was) { was = lo; v0 = VAL[D[p.off[lo]! + (p.rows[lo] === 720 ? d : d >> 1) * p.gates[lo]! + t.gate[i * T + lo]!]!]!; const g = lo + 1 < T ? t.gate[i * T + lo + 1]! : -1; v1 = g < 0 ? v0 : VAL[D[p.off[lo + 1]! + (p.rows[lo + 1] === 720 ? d : d >> 1) * p.gates[lo + 1]! + g]!]!; }
        const v = v0 + (v1 - v0) * t.part[e]!;
        if (wt[k] === 1e-9) { sum[k] = 0; wt[k] = 0; } if (join === "mean") { sum[k]! += w * v; wt[k]! += w; } else if (join === "max") { if (!wt[k] || v > sum[k]!) sum[k] = v; wt[k] = 1; } else if (w > wt[k]!) { sum[k] = v; wt[k] = w; }
      }
    }
    let best = -99, vil = 0; for (let k = 0; k < K; k++) { const v = (col[k] = wt[k]! > 0 ? (join === "mean" || wt[k] === 1e-9 ? sum[k]! / wt[k]! : sum[k]!) : -99); if (v > best) best = v; }
    col[K] = -99; if (best < rule.least) continue; out.comp[c] = Math.round((best + 33) * 2);
    const top = (T: number) => { if (best < T) return 0; let k = K - 1; while (k >= 0 && (col[k]! < T || wt[k] === 1e-9)) k--; if (k < 0) return 0; const u = col[k + 1]!, z = (k + 1) * DZ + (u > -99 ? ((col[k]! - T) / (col[k]! - u)) * DZ : 0); return Math.min(255, Math.max(1, Math.round(z * 10))); };
    out.top18[c] = top(18); out.top30[c] = top(30); out.top50[c] = top(50); out.top60[c] = top(60);
    if (best >= 18) { for (let k = 0; k < K; k++) if (col[k]! >= 18) vil += 3.44e-6 * 10 ** ((Math.min(56, col[k]!) / 10) * (4 / 7)) * DZ * 1000; out.vil[c] = Math.min(255, Math.round(vil * 2)); }
    if (best > 40) {
      const la = box.north - (y + 0.5) * box.step, lo = box.west + (x + 0.5) * box.step, e = Math.min(env.rows - 1, Math.max(0, Math.floor((env.lat0 - la) / env.step))) * env.cols + Math.min(env.cols - 1, Math.max(0, Math.floor((lo - env.lon0) / env.step))), h0 = env.zero[e]!, h2 = env.m20[e]!; let s = 0;
      for (let k = 0; k < K; k++) { const v = col[k]!, z = (k + 1) * DZ; if (v <= 40 || z <= h0) continue; const wT = z >= h2 ? 1 : (z - h0) / (h2 - h0), wZ = v >= 50 ? 1 : (v - 40) / 10; s += wT * wZ * 5e-6 * 10 ** (0.084 * v) * DZ * 1000; }
      out.shi[c] = 0.1 * s;
    }
  }
  return out;
}
/** Which radars can see a box. */
export function inReach<X extends { p: Pack; t: Tables }>(box: Box, all: X[]): X[] {
  const s = box.north - box.rows * box.step, e = box.west + box.cols * box.step;
  return all.filter(({ p, t }) => { const la = Math.min(box.north, Math.max(s, p.lat)), lo = Math.min(e, Math.max(box.west, p.lon)), dy = (la - p.lat) * 111.2, dx = (lo - p.lon) * 111.2 * Math.cos((Math.max(Math.abs(la), Math.abs(p.lat)) * Math.PI) / 180); return Math.hypot(dx, dy) < t.n * p.dr; });
}
