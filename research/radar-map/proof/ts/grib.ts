// One GRIB2 message with "complex packing and spatial differencing" (template 5.3, what the short forecast uses) or plain complex packing (5.2) -> values row by row.
export function grib2(b: Uint8Array): { v: Float32Array; ni: number; nj: number } {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength); let p = 16, ni = 0, nj = 0, s5 = 0, s7 = 0, s6 = 0;
  while (p < b.length - 4) { const n = d.getUint32(p), s = b[p + 4]!; if (s === 3) { ni = d.getUint32(p + 30); nj = d.getUint32(p + 34); } else if (s === 5) s5 = p; else if (s === 6) s6 = p; else if (s === 7) { s7 = p; break; } p += n; }
  if (!s5 || !s7 || b[s6 + 5] !== 255) throw new Error("no such GRIB file expected");
  const i16 = (o: number) => { const x = d.getUint16(o); return x & 0x8000 ? -(x & 0x7fff) : x; }, tpl = d.getUint16(s5 + 9), n = d.getUint32(s5 + 5), R = d.getFloat32(s5 + 11), E = 2 ** i16(s5 + 15), D = 10 ** -i16(s5 + 17), bits = b[s5 + 19]!, v = new Float32Array(n);
  if (tpl !== 2 && tpl !== 3) throw new Error("packing " + tpl);
  const NG = d.getUint32(s5 + 31), refW = b[s5 + 35]!, bW = b[s5 + 36]!, refL = d.getUint32(s5 + 37), inc = b[s5 + 41]!, last = d.getUint32(s5 + 42), bL = b[s5 + 46]!, ord = tpl === 3 ? b[s5 + 47]! : 0, nb = tpl === 3 ? b[s5 + 48]! : 0;
  let q = s7 + 5; const big = () => { let x = b[q]! & 0x7f; for (let i = 1; i < nb; i++) x = x * 256 + b[q + i]!; if (b[q]! & 0x80) x = -x; q += nb; return x; };
  const h1 = ord > 0 ? big() : 0, h2 = ord > 1 ? big() : 0, min = ord > 0 ? big() : 0;
  let acc = 0, have = 0; const get = (w: number) => { let x = 0; while (w > 0) { if (!have) { acc = b[q++]!; have = 8; } const t = Math.min(w, have); x = x * (1 << t) + ((acc >> (have - t)) & ((1 << t) - 1)); have -= t; w -= t; } return x; }, align = () => { have = 0; };
  const ref = new Float64Array(NG), wid = new Uint8Array(NG), len = new Uint32Array(NG); for (let i = 0; i < NG; i++) ref[i] = get(bits); align(); for (let i = 0; i < NG; i++) wid[i] = refW + get(bW); align(); for (let i = 0; i < NG; i++) len[i] = refL + inc * get(bL); align(); len[NG - 1] = last;
  let k = 0, a = h1, c = h2; for (let g = 0; g < NG; g++) for (let i = 0; i < len[g]!; i++, k++) {
    let x = ref[g]! + (wid[g] ? get(wid[g]!) : 0);
    if (ord === 1) { x = k === 0 ? h1 : x + min + a; a = x; } else if (ord === 2) { if (k === 0) x = h1; else if (k === 1) x = h2; else { x = x + min + 2 * c - a; a = c; c = x; } }
    v[k] = (R + x * E) * D; }
  return { v, ni, nj };
}
/** Square of 2r+1 cells: mean or highest. */
export function box(v: Float32Array, W: number, H: number, r: number, top: boolean): Float32Array {
  const pass = (s: Float32Array, n: number, m: number, a: number, b: number) => { const o = new Float32Array(s.length); for (let j = 0; j < m; j++) { const q = j * b; if (top) { for (let i = 0; i < n; i++) { let x = -1e9; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { const y = s[q + k * a]!; if (y > x) x = y; } o[q + i * a] = x; } } else { let x = 0, c = 0; for (let i = -r; i < n; i++) { if (i + r < n) { x += s[q + (i + r) * a]!; c++; } if (i - r - 1 >= 0) { x -= s[q + (i - r - 1) * a]!; c--; } if (i >= 0) o[q + i * a] = x / c; } } } return o; };
  return pass(pass(v, W, H, 1, W), H, W, W, 1);
}
const D = Math.PI / 180, RE = 6371229, P1 = 38.5 * D, N = Math.sin(P1), FF = (Math.cos(P1) * Math.tan(Math.PI / 4 + P1 / 2) ** N) / N, rho = (p: number) => (RE * FF) / Math.tan(Math.PI / 4 + p / 2) ** N, R0 = rho(P1), xy = (la: number, lo: number) => [rho(la) * Math.sin(N * (lo + 97.5 * D)), R0 - rho(la) * Math.cos(N * (lo + 97.5 * D))] as const, [X0, Y0] = xy(21.138123 * D, (237.280472 - 360) * D);
/** Cell of the forecast's 3 km grid for a place (radians), -1 outside. */
export function cellOf(la: number, lo: number): number { const [x, y] = xy(la, lo), i = Math.round((x - X0) / 3000), j = Math.round((y - Y0) / 3000); return i < 0 || j < 0 || i >= 1799 || j >= 1059 ? -1 : j * 1799 + i; }
