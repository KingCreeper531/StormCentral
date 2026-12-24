/** A volume cleaned and averaged to cells of `dr` km along the beam: what stays in memory for each radar. Levels as in N0B (dBZ = level / 2 - 33), 0 = looked, nothing there. */
import type { Volume, Cut } from "./vol";
export const KE = (4 / 3) * 6371;
export interface Pack { site: string; time: number; lat: number; lon: number; h: number; dr: number; reach: number; el: Float64Array; at: Float64Array; rows: Int32Array; gates: Int32Array; off: Int32Array; data: Uint8Array }
const LIN = new Float64Array(256); for (let i = 2; i < 256; i++) LIN[i] = 10 ** ((i / 2 - 33) / 10);
const height = (r: number, el: number, h0: number) => Math.sqrt(r * r + KE * KE + 2 * r * KE * Math.sin((el * Math.PI) / 180)) - KE + h0;
export interface PackOptions { dr: number; reach: number; fine: boolean; top: number; clean?: boolean }
export function pack(v: Volume, o: PackOptions): Pack {
  // The newest turn at every angle, the one with the likeness when there are two.
  const pick = new Map<number, Cut>();
  for (const c of v.cuts) { if (!c.ref) continue; const k = Math.round(c.el * 10), p = pick.get(k); if (!p || (!!c.rho >= !!p.rho && c.t >= p.t) || (c.rho && !p.rho)) pick.set(k, c); }
  const cuts = [...pick.values()].sort((a, b) => a.el - b.el), n = cuts.length;
  const p: Pack = { site: v.site, time: v.time, lat: v.lat, lon: v.lon, h: v.h, dr: o.dr, reach: o.reach, el: new Float64Array(n), at: new Float64Array(n), rows: new Int32Array(n), gates: new Int32Array(n), off: new Int32Array(n), data: new Uint8Array(0) };
  const parts: Uint8Array[] = []; let off = 0;
  cuts.forEach((c, t) => {
    const ref = c.ref!, rho = c.rho; const rows = c.rows === 720 && o.fine ? 720 : 360, k = c.rows / rows;
    let ng = Math.min(Math.ceil(o.reach / o.dr), Math.ceil((ref.first + ref.ng * ref.gate) / o.dr)); while (ng > 1 && height((ng - 1) * o.dr, c.el, v.h) > o.top) ng--;
    const per = Math.round(o.dr / ref.gate), g0 = Math.round(ref.first / ref.gate) - 0; // gate i covers from first + i*gate - half
    const out = new Uint8Array(rows * ng), like = new Float32Array(rows * ng).fill(-1);
    const rowZ = new Float64Array(ng), rowN = new Int32Array(ng), rowR = new Float64Array(ng), rowC = new Int32Array(ng);
    for (let r = 0; r < rows; r++) {
      rowZ.fill(0); rowN.fill(0); rowR.fill(0); rowC.fill(0);
      for (let q = 0; q < k; q++) {
        const a = (r * k + q) * ref.ng, end = Math.min(ref.ng, ng * per - g0), b = (r * k + q) * (rho?.ng ?? 0), rn = rho && rho.gate === ref.gate && rho.first === ref.first ? rho.ng : 0;
        for (let g = 0; g < end; g++) {
          const j = ((g + g0) / per) | 0, x = ref.data[a + g]!; rowN[j]!++;
          if (x > 1) { rowZ[j]! += LIN[x]!; if (g < rn) { const y = rho!.data[b + g]!; if (y > 1) { rowR[j]! += y; rowC[j]!++; } } }
        }
      }
      for (let j = 0; j < ng; j++) { if (rowZ[j]! > 0) { const db = 10 * Math.log10(rowZ[j]! / rowN[j]!); out[r * ng + j] = db < -10 ? 0 : Math.min(255, Math.round((db + 33) * 2)); if (rowC[j]) like[r * ng + j] = (rowR[j]! / rowC[j]! - rho!.offset) / rho!.scale; } }
    }
    if (o.clean !== false && rho) sweepClean(out, like, rows, ng, c.el, v.h, o.dr);
    p.el[t] = c.el; p.at[t] = c.t; p.rows[t] = rows; p.gates[t] = ng; p.off[t] = off; parts.push(out); off += out.length;
  });
  p.data = new Uint8Array(off); parts.forEach((x, t) => p.data.set(x, p.off[t]!));
  return p;
}
/** Birds, insects and ground: low in the air, weak or medium, and unlike each other. Higher than 5 km above the radar nothing is taken away. */
function sweepClean(out: Uint8Array, like: Float32Array, rows: number, ng: number, el: number, h0: number, dr: number) {
  let end = ng; while (end > 1 && height((end - 1) * dr, el, 0) > 5) end--;
  const drop = new Uint8Array(rows * end);
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) {
    const i = r * ng + j; if (!out[i]) continue;
    let s = 0, n = 0; for (let a = -1; a <= 1; a++) { const q = ((r + a + rows) % rows) * ng; for (let b = Math.max(0, j - 1); b <= Math.min(ng - 1, j + 1); b++) { const y = like[q + b]!; if (y >= 0) { s += y; n++; } } }
    if (n && s / n < 0.9 && out[i]! < 146 /* 40 dBZ */) drop[r * end + j] = 1;
  }
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) if (drop[r * end + j]) out[r * ng + j] = 0;
}
/** One file per volume, for replaying: a line of JSON, then the levels. */
export function save(p: Pack): Uint8Array { const { data, ...h } = p; const j = new TextEncoder().encode(JSON.stringify(h, (_, x) => (ArrayBuffer.isView(x) ? Array.from(x as unknown as number[]) : x)) + "\n"); const b = new Uint8Array(j.length + data.length); b.set(j); b.set(data, j.length); return b; }
export function load(b: Uint8Array): Pack { const e = b.indexOf(10), h = JSON.parse(new TextDecoder().decode(b.subarray(0, e))); return { ...h, el: Float64Array.from(h.el), at: Float64Array.from(h.at), rows: Int32Array.from(h.rows), gates: Int32Array.from(h.gates), off: Int32Array.from(h.off), data: b.slice(e + 1) }; }
