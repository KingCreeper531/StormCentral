/** The same 3D join as cube.ts ("mean", none = 0 dBZ), with the empty parts skipped. The hot part exists twice: plain code here, and cube.stormy. */
import { KE, type Pack } from "./pack"; import { K, DZ, type Env, type Box, type Rule } from "./cube"; import { cube } from "@/lib/stormy/kernels/cube";
/** What a radar's tilts mean for each distance over the ground; worked out once per volume. */
export interface Tab { n: number; T: number; wgt: Float32Array; k0: Uint8Array; k1: Uint8Array; seg: Uint8Array; gate: Int16Array; part: Float32Array; column: Uint8Array; kf: Uint8Array }
export function tab(p: Pack, rule: Rule): Tab {
  const T = p.el.length, n = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), t0: Tab = { n, T, wgt: new Float32Array(n), k0: new Uint8Array(n), k1: new Uint8Array(n), seg: new Uint8Array(n * (T + 1)), gate: new Int16Array(n * T).fill(-1), part: new Float32Array(n * K), column: new Uint8Array(360 * n), kf: new Uint8Array(n).fill(K) }, hs = new Float64Array(T), cs = Array.from(p.el, (e) => [Math.cos((e * Math.PI) / 180), (e * Math.PI) / 180] as const);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * p.dr, f = s / KE, half = (s * 0.5 * Math.PI) / 180, sf = KE * Math.sin(f); let last = -1; t0.wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) { const c = Math.cos(cs[t]![1] + f); hs[t] = (KE * cs[t]![0]) / c - KE + p.h; const g = Math.floor(sf / c / p.dr); if (g < p.gates[t]!) { t0.gate[i * T + t] = g; last = t; } }
    // Tilts are used up to the first one that's gone past 20 km (or past its last gate).
    let up = 0; while (up <= last && t0.gate[i * T + up]! >= 0) up++;
    let k = Math.max(0, Math.ceil((hs[0]! - half) / DZ) - 1); const end = up === 0 ? k : Math.min(K, Math.floor((up === T ? hs[T - 1]! + half : hs[up]!) / DZ - 1e-9)); t0.k0[i] = k; t0.k1[i] = Math.max(k, end);
    for (let t = 0; t <= T; t++) { t0.seg[i * (T + 1) + t] = Math.min(k, t0.k1[i]!); if (t < up) while (k < end && (t === T - 1 || (k + 1) * DZ < hs[t + 1]!)) { const z = (k + 1) * DZ; t0.part[i * K + k] = z <= hs[t]! || t + 1 >= up ? 0 : (z - hs[t]!) / (hs[t + 1]! - hs[t]!); k++; } }
    if (rule.fill !== undefined && s < 45 && up === T) { t0.kf[i] = t0.k1[i]!; for (let q = t0.k1[i]!; q < K; q++) t0.part[i * K + q] = rule.fill * Math.max(0, (q + 1) * DZ - hs[T - 1]!); }
  }
  for (let t = 0; t < T; t++) { const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t]!; for (let a = 0; a < 360; a++) for (let q = 0; q < two; q++) { const row = p.off[t]! + (a * two + q) * ng; for (let i = 0; i < n; i++) { const g = t0.gate[i * T + t]!; if (g < 0) continue; const x = p.data[row + g]!; if (x > t0.column[a * n + i]!) t0.column[a * n + i] = x; } } }
  return t0;
}
export interface Out { comp: Uint8Array; tops: Uint8Array; shi: Float32Array; vil: Uint8Array }
/** Everything the hot part reads, in long lists: one start per radar. */
export interface Lists { M: number; lat: Float64Array; lon: Float64Array; n: Int32Array; T: Int32Array; one: Int32Array; two: Int32Array; three: Int32Array; tilt: Int32Array; wgt: Float32Array; k0: Uint8Array; k1: Uint8Array; seg: Uint8Array; gate: Int16Array; part: Float32Array; column: Uint8Array; kf: Uint8Array; off: Int32Array; gates: Int32Array; fine: Uint8Array; data: Uint8Array }
export function lists(R: { p: Pack; t: Tab }[]): Lists {
  const M = R.length, sum = (f: (r: { p: Pack; t: Tab }) => number) => R.reduce((a, r) => a + f(r), 0), N = sum((r) => r.t.n), G = sum((r) => r.t.n * r.t.T), S = sum((r) => r.t.T);
  const l: Lists = { M, lat: new Float64Array(M), lon: new Float64Array(M), n: new Int32Array(M), T: new Int32Array(M), one: new Int32Array(M), two: new Int32Array(M), three: new Int32Array(M), tilt: new Int32Array(M), wgt: new Float32Array(N), k0: new Uint8Array(N), k1: new Uint8Array(N), seg: new Uint8Array(G + N), gate: new Int16Array(G), part: new Float32Array(N * K), column: new Uint8Array(360 * N), kf: new Uint8Array(N), off: new Int32Array(S), gates: new Int32Array(S), fine: new Uint8Array(S), data: new Uint8Array(sum((r) => r.p.data.length)) };
  let a = 0, g = 0, s = 0, d = 0; R.forEach(({ p, t }, m) => { l.lat[m] = p.lat; l.lon[m] = p.lon; l.n[m] = t.n; l.T[m] = t.T; l.one[m] = a; l.two[m] = g; l.three[m] = g + a; l.tilt[m] = s; l.wgt.set(t.wgt, a); l.k0.set(t.k0, a); l.k1.set(t.k1, a); l.seg.set(t.seg, g + a); l.gate.set(t.gate, g); l.part.set(t.part, a * K); l.column.set(t.column, a * 360); l.kf.set(t.kf, a); for (let q = 0; q < t.T; q++) { l.off[s + q] = d + p.off[q]!; l.gates[s + q] = p.gates[q]!; l.fine[s + q] = p.rows[q] === 720 ? 1 : 0; } l.data.set(p.data, d); a += t.n; g += t.n * t.T; s += t.T; d += p.data.length; });
  return l;
}
/** Heights of 0 and -20 C for the box, one per cell of a coarse grid (the env's own). */
export function plain(b: Box, l: Lists, pick: Int32Array, dr: number, env: Env, least: number): Out {
  const N = b.rows * b.cols, M = pick.length, o: Out = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) };
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, lv = 66 + 2 * least;
  for (let m = 0; m < M; m++) {
    const q0 = pick[m]!, s1 = Math.sin(l.lat[q0]! * R), c1 = Math.cos(l.lat[q0]! * R), sl = new Float64Array(b.cols), cl = new Float64Array(b.cols), n = l.n[q0]!, col = l.one[q0]! * 360;
    for (let x = 0; x < b.cols; x++) { const d = (b.west + (x + 0.5) * b.step - l.lon[q0]!) * R; sl[x] = Math.sin(d); cl[x] = Math.cos(d); }
    for (let y = 0; y < b.rows; y++) { const la = (b.north - (y + 0.5) * b.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, q1 = s1 * c2;
      for (let x = 0; x < b.cols; x++) { const X = c2 * sl[x]!, Y = a - q1 * cl[x]!, q = X * X + Y * Y, i = Math.floor((6371 * Math.sqrt(q) * (1 + q / 6)) / dr), c = m * N + y * b.cols + x; if (i >= n) { dist[c] = -1; continue; }
        const e = turn(X, Y); dist[c] = i; dir[c] = e; if (l.column[col + (e >> 1) * n + i]! >= lv) wet[y * b.cols + x] = 1; } }
  }
  const sum = new Float64Array(K), wt = new Float64Array(K + 1), v = new Float64Array(K + 1), sf = new Float64Array(K), wf = new Float64Array(K), soft = new Uint8Array(K + 1);
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
    const c = y * b.cols + x; if (!wet[c]) continue; sum.fill(0); wt.fill(0); let filled = K;
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c]!; if (i < 0) continue; const r = pick[m]!, n = l.n[r]!, T = l.T[r]!, one = l.one[r]! + i, w = l.wgt[one]!, d = dir[m * N + c]!;
      const a = l.k0[one]!, z = l.k1[one]!; if (a >= z) continue; wt[a]! += w; wt[z]! -= w;
      if (!l.column[l.one[r]! * 360 + (d >> 1) * n + i]) continue;
      const g0 = l.two[r]! + i * T, s0 = l.three[r]! + i * (T + 1), t0 = l.tilt[r]!, p0 = one * K; let lo = at(l, g0, t0, d);
      for (let t = 0; t < T; t++) { const hi = t + 1 < T ? at(l, g0 + t + 1, t0 + t + 1, d) : lo; if (lo > 0 || hi > 0) { const e = l.seg[s0 + t + 1]!; for (let k = l.seg[s0 + t]!; k < e; k++) sum[k]! += w * (lo + (hi - lo) * l.part[p0 + k]!); } lo = hi; }
      const kf = l.kf[one]!; if (kf < K && lo > 0) { if (filled === K) { sf.fill(0); wf.fill(0); } if (kf < filled) filled = kf; for (let k = kf; k < K; k++) { sf[k]! += w * Math.max(0, lo - l.part[p0 + k]!); wf[k]! += w; } }
    }
    let best = -99, run = 0; for (let k = 0; k < K; k++) { run += wt[k]!; let q = run > 1e-7 ? sum[k]! / run : -99; soft[k] = 0; if (k >= filled && q === -99 && wf[k]!) { q = sf[k]! / wf[k]!; soft[k] = 1; } v[k] = q; if (q > best) best = q; } v[K] = -99;
    if (best < least) continue; o.comp[c] = Math.floor((best + 33) * 2 + 0.5);
    for (let h = 0; h < 4; h++) { const th = h === 0 ? 18 : h === 1 ? 30 : h === 2 ? 50 : 60; if (best < th) break; let k = K - 1; while (k >= 0 && (v[k]! < th || soft[k])) k--; if (k < 0) break; const u = v[k + 1]!; o.tops[c * 4 + h] = Math.floor(Math.min(255, ((k + 1) * DZ + (u > -99 ? ((v[k]! - th) / (v[k]! - u)) * DZ : 0)) * 10) + 0.5); }
    if (best >= 18) { let s = 0; for (let k = 0; k < K; k++) if (v[k]! >= 18) s += 0.00172 * Math.exp(Math.min(56, v[k]!) * 0.13157629102823121); o.vil[c] = Math.floor(Math.min(255, s * 2) + 0.5); }
    if (best > 40) { const la = b.north - (y + 0.5) * b.step, ln = b.west + (x + 0.5) * b.step, e = Math.min(env.rows - 1, Math.max(0, Math.floor((env.lat0 - la) / env.step))) * env.cols + Math.min(env.cols - 1, Math.max(0, Math.floor((ln - env.lon0) / env.step))), h0 = env.zero[e]!, h2 = env.m20[e]!; let s = 0; for (let k = 0; k < K; k++) { const q = v[k]!, z = (k + 1) * DZ; if (q <= 40 || z <= h0) continue; s += (z >= h2 ? 1 : (z - h0) / (h2 - h0)) * (q >= 50 ? 1 : (q - 40) / 10) * 0.0025 * Math.exp(0.19341714781149986 * q); } o.shi[c] = 0.1 * s; }
  }
  return o;
}
const at = (l: Lists, g: number, t: number, d: number) => { const j = l.gate[g]!; if (j < 0) return 0; const x = l.data[l.off[t]! + (l.fine[t] ? d : d >> 1) * l.gates[t]! + j]!; return x > 66 ? x / 2 - 33 : 0; };
/** Direction in half degrees, 0 to 719, from an arc tangent good to 0.001 degrees. */
const turn = (X: number, Y: number) => { const a = Math.abs(X), b = Math.abs(Y), q = Math.min(a, b) / (Math.max(a, b) + 1e-12), s = q * q; let r = q * (0.99997726 + s * (-0.33262347 + s * (0.19354346 + s * (-0.11643287 + s * (0.05265332 + s * -0.01172120))))); if (a > b) r = Math.PI / 2 - r; if (Y < 0) r = Math.PI - r; if (X < 0) r = 2 * Math.PI - r; return Math.min(719, Math.floor(r * (360 / Math.PI))); };
/** Every box of one round: the radars' lists are copied into the program's memory once. */
export function stormy(boxes: { b: Box; pick: Int32Array }[], l: Lists, dr: number, env: Env, least: number, done: (b: Box, o: Out) => void) {
  const R = Math.PI / 180;
  cube.run((s) => {
    const h = <A extends Float32Array | Float64Array | Int32Array | Int16Array | Uint8Array>(a: A) => s.hold(a), H = { n: h(l.n), T: h(l.T), one: h(l.one), two: h(l.two), three: h(l.three), tilt: h(l.tilt), wgt: h(l.wgt), k0: h(l.k0), k1: h(l.k1), seg: h(l.seg), gate: h(l.gate), part: h(l.part), column: h(l.column), off: h(l.off), gates: h(l.gates), fine: h(l.fine), data: h(l.data), lat: h(l.lat), zero: h(env.zero), m20: h(env.m20) };
    for (const { b, pick } of boxes) {
      const N = b.rows * b.cols, M = pick.length, o: Out = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) }, sl = new Float64Array(M * b.cols), cl = new Float64Array(M * b.cols); for (let m = 0; m < M; m++) for (let x = 0; x < b.cols; x++) { const d = (b.west + (x + 0.5) * b.step - l.lon[pick[m]!]!) * R; sl[m * b.cols + x] = Math.sin(d); cl[m * b.cols + x] = Math.cos(d); }
      s.join(b.rows, b.cols, b.north, b.west, b.step, dr, least, pick, H.lat, sl, cl, H.n, H.T, H.one, H.two, H.three, H.tilt, H.wgt, H.k0, H.k1, H.seg, H.gate, H.part, H.column, H.off, H.gates, H.fine, H.data, env.lat0, env.lon0, env.step, { data: H.zero, rows: env.rows, cols: env.cols }, { data: H.m20, rows: env.rows, cols: env.cols }, o.comp, o.tops, o.shi, o.vil); done(b, o);
    }
  });
}
