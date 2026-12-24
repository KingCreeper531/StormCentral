// How echo moves around a radar: one arrow for the whole circle (as mosaic/motion.ts of the running build does it) and a field of arrows, one every 20 km.
export const CELL = 2, HALF = 120, N = 2 * HALF, NODE = 10, NN = 23; // km a cell, cells; nodes every 20 km from -220 to 220 km, north to south
const MOST = 40;
export interface Polar { rows: number; gates: number; first: number; gate: number; el: number; data: Uint8Array } // rows: even steps of azimuth from north; level = N0B's
const RE = 6371.0088, KA = (4 / 3) * RE, D = Math.PI / 180;
export const ground = (sl: number, el: number) => KA * Math.asin((sl * Math.cos(el * D)) / Math.sqrt(sl * sl + KA * KA + 2 * sl * KA * Math.sin(el * D)));
/** 2 km cells, the strongest echo in each, 0 = under `from` dBZ; counts up to `upTo` dB above that. */
export function grid(p: Polar, from: number, upTo: number): Uint8Array {
  const out = new Uint8Array(N * N), lo = (from + 32) * 2 + 1, top = upTo * 2, km = Float32Array.from({ length: p.gates }, (_, g) => ground(p.first + (g + 0.5) * p.gate, p.el) / CELL);
  for (let r = 0; r < p.rows; r++) { const a = ((r + 0.5) / p.rows) * 2 * Math.PI, x = Math.sin(a), y = -Math.cos(a);
    for (let g = 0, o = r * p.gates; g < p.gates && km[g]! < HALF - 1; g += 2) { const v = Math.min(top, p.data[o + g]! - lo); if (v <= 0) continue; const i = ((HALF + y * km[g]!) | 0) * N + ((HALF + x * km[g]!) | 0); if (v > out[i]!) out[i] = v; } }
  return out;
}
const half = (a: Uint8Array, w: number) => { const h = w >> 1, o = new Uint8Array(h * h); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const i = 2 * y * w + 2 * x; o[y * h + x] = (a[i]! + a[i + 1]! + a[i + w]! + a[i + w + 1]!) >> 2; } return o; };
function match(a: Uint8Array, b: Uint8Array, w: number, dx: number, dy: number) { let ab = 0, aa = 0, bb = 0; for (let y = Math.max(0, dy); y < Math.min(w, w + dy); y++) { const f = (y - dy) * w - dx, t = y * w; for (let x = Math.max(0, dx), e = Math.min(w, w + dx); x < e; x++) { const p = a[f + x]!, q = b[t + x]!; ab += p * q; aa += p * p; bb += q * q; } } return aa && bb ? ab / Math.sqrt(aa * bb) : 0; }
const between = (l: number, m: number, r: number) => (l - 2 * m + r < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / (l - 2 * m + r))) : 0);
/** One arrow [east, north] in m/s and how alike the two are, or null. */
export function one(a: Uint8Array, b: Uint8Array, sec: number): [number, number, number] | null {
  const some = (v: Uint8Array) => { let n = 0; for (const x of v) if (x) n++; return n >= 60; }; if (!some(a) || !some(b)) return null;
  const best = (p: Uint8Array, q: Uint8Array, w: number, cx: number, cy: number, far: number) => { let r = [cx, cy, -1]; for (let y = cy - far; y <= cy + far; y++) for (let x = cx - far; x <= cx + far; x++) { const m = match(p, q, w, x, y); if (m > r[2]!) r = [x, y, m]; } return r; };
  const r = best(half(a, N), half(b, N), HALF, 0, 0, Math.ceil((MOST * sec) / 1000 / (2 * CELL))), [dx, dy, m] = best(a, b, N, r[0]! * 2, r[1]! * 2, 1) as [number, number, number]; if (m < 0.5) return null;
  const at = (x: number, y: number) => match(a, b, N, dx + x, dy + y), k = (CELL * 1000) / sec, e = (dx + between(at(-1, 0), m, at(1, 0))) * k, n = -(dy + between(at(0, -1), m, at(0, 1))) * k; return Math.hypot(e, n) > MOST ? null : [e, n, m];
}
/** Arrows on NN x NN nodes: [east, north, trust] each, not smoothed yet. Around the guess, at most `off` m/s away from it. */
export function local(a: Uint8Array, b: Uint8Array, sec: number, guess: [number, number], win: number, off: number): Float32Array {
  const k = (CELL * 1000) / sec, cx = Math.round(guess[0] / k), cy = Math.round(-guess[1] / k), S = Math.max(2, Math.ceil(off / k)), n = 2 * S + 1, M = N + 1, out = new Float32Array(NN * NN * 3), C = new Float32Array(n * n * NN * NN).fill(-1), I = [new Float64Array(M * M), new Float64Array(M * M), new Float64Array(M * M)], [Iab, Iaa, Ibb] = I as [Float64Array, Float64Array, Float64Array], mass = new Float32Array(NN * NN);
  const box = (T: Float64Array, x0: number, y0: number, x1: number, y1: number) => T[y1 * M + x1]! - T[y0 * M + x1]! - T[y1 * M + x0]! + T[y0 * M + x0]!;
  for (let sy = 0; sy < n; sy++) for (let sx = 0; sx < n; sx++) { const dx = cx + sx - S, dy = cy + sy - S;
    for (let y = 0; y < N; y++) { let ab = 0, aa = 0, bb = 0; const o = y * N, ya = y - dy, i = (y + 1) * M, q = ya * N - dx; for (let x = 0; x < N; x++) { const u = ya >= 0 && ya < N && x - dx >= 0 && x - dx < N ? a[q + x]! : 0, v = b[o + x]!; ab += u * v; aa += u * u; bb += v * v; Iab[i + x + 1] = Iab[i - M + x + 1]! + ab; Iaa[i + x + 1] = Iaa[i - M + x + 1]! + aa; Ibb[i + x + 1] = Ibb[i - M + x + 1]! + bb; } }
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { const x = HALF + (i - 11) * NODE, y = HALF + (j - 11) * NODE, x0 = Math.max(0, x - win), x1 = Math.min(N, x + win), y0 = Math.max(0, y - win), y1 = Math.min(N, y + win), aa = box(Iaa, x0, y0, x1, y1), bb = box(Ibb, x0, y0, x1, y1); if (aa > 0 && bb > 0) C[(sy * n + sx) * NN * NN + j * NN + i] = box(Iab, x0, y0, x1, y1) / Math.sqrt(aa * bb); mass[j * NN + i] = bb; } }
  const c = (sx: number, sy: number, o: number) => C[(sy * n + sx) * NN * NN + o]!;
  for (let o = 0; o < NN * NN; o++) { let m = -1, bx = 0, by = 0; for (let sy = 0; sy < n; sy++) for (let sx = 0; sx < n; sx++) if (c(sx, sy, o) > m) { m = c(sx, sy, o); bx = sx; by = sy; }
    if (m < 0.5 || mass[o]! < 4000 || bx === 0 || by === 0 || bx === n - 1 || by === n - 1) continue; // at the edge of the search: no top found
    out[o * 3] = (cx + bx - S + between(c(bx - 1, by, o), m, c(bx + 1, by, o))) * k; out[o * 3 + 1] = -(cy + by - S + between(c(bx, by - 1, o), m, c(bx, by + 1, o))) * k; out[o * 3 + 2] = (m - 0.5) * 2 * Math.min(1, mass[o]! / 40000); }
  return out;
}
/** Smoothed with the neighbours (bell of `km`), and pulled to the one arrow where little is known. */
export function smooth(f: Float32Array, guess: [number, number], km: number, pull: number): Float32Array {
  const out = new Float32Array(NN * NN * 2), r = Math.ceil((2.5 * km) / 20), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-(((i - r) * 20) ** 2) / 2 / km / km));
  for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { let s = pull, e = guess[0] * pull, n = guess[1] * pull; for (let y = Math.max(0, j - r); y <= Math.min(NN - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(NN - 1, i + r); x++) { const o = (y * NN + x) * 3, q = f[o + 2]! * w[y - j + r]! * w[x - i + r]!; s += q; e += q * f[o]!; n += q * f[o + 1]!; } out[(j * NN + i) * 2] = e / s; out[(j * NN + i) * 2 + 1] = n / s; }
  return out;
}
