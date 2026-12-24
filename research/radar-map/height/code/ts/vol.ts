/** Reads a whole Level II volume in one pass: every tilt's rain echo (REF), likeness (RHO) and, when asked, wind (VEL). */
import { unpackRecord } from "@/lib/pro/nexrad/level2";
export interface Layer { first: number; gate: number; ng: number; scale: number; offset: number; data: Uint8Array }
/** One turn of the antenna. Rows are fixed directions: row i looks at (i + 0.5) * 360 / rows degrees. */
export interface Cut { el: number; t: number; rows: number; nyq: number; ref?: Layer; rho?: Layer; vel?: Layer; zdr?: Layer }
export interface Volume { site: string; time: number; lat: number; lon: number; h: number; vcp: number; cuts: Cut[]; bad: number; ms: { bz: number; rest: number } }
const str = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
const NAMES = { REF: "ref", RHO: "rho", VEL: "vel", ZDR: "zdr" } as const;
export function readVolume(file: Uint8Array, want: (keyof typeof NAMES)[] = ["REF", "RHO"], unpack: (b: Uint8Array) => Uint8Array | null = unpackRecord): Volume {
  const fv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (str(file, 0, 4) !== "AR2V") throw new Error("not a volume");
  const v: Volume = { site: str(file, 20, 4), time: (fv.getUint32(12) - 1) * 86400000 + fv.getUint32(16), lat: 0, lon: 0, h: 0, vcp: 0, cuts: [], bad: 0, ms: { bz: 0, rest: 0 } };
  let angles: number[] = [];
  const by = new Map<number, { cut: Cut; seen: Uint8Array }>();
  let tb = 0; const t00 = performance.now();
  for (let pos = 24; pos + 4 <= file.length; ) {
    const size = Math.abs(fv.getInt32(pos)); pos += 4;
    if (!size || pos + size > file.length) break;
    const t0 = performance.now(); const rec = unpack(file.subarray(pos, pos + size)); tb += performance.now() - t0; pos += size;
    if (!rec) { v.bad++; continue; }
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    for (let p = 0; p + 28 <= rec.length; ) {
      const hw = dv.getUint16(p + 12), type = hw ? rec[p + 15]! : 0;
      let step = 2432; if (hw === 65535) step = ((dv.getUint16(p + 24) << 16) | dv.getUint16(p + 26)) + 12; else if (hw && (type === 31 || type === 29)) step = 12 + 2 * hw;
      const o = p + 28;
      if (type === 5 && !angles.length) { const n = dv.getUint16(o + 6); v.vcp = dv.getUint16(o + 4); for (let i = 0; i < n && i < 40; i++) angles.push(Math.round((dv.getUint16(o + 22 + i * 46) * 36000) / 65536) / 100); }
      else if (type === 31 && o + 32 < rec.length) {
        const az = dv.getFloat32(o + 12), half = rec[o + 20] === 1, num = rec[o + 22]!, blocks = dv.getUint16(o + 30);
        let g = by.get(num);
        if (!g) { const rows = half ? 720 : 360; g = { cut: { el: angles[num - 1] ?? Math.round(dv.getFloat32(o + 24) * 100) / 100, t: (dv.getUint16(o + 8) - 1) * 86400000 + dv.getUint32(o + 4), rows, nyq: 0 }, seen: new Uint8Array(rows) }; by.set(num, g); }
        const c = g.cut, row = Math.min(c.rows - 1, Math.floor((((az % 360) + 360) % 360) * c.rows / 360)); g.seen[row] = 1;
        for (let b = 0; b < blocks; b++) {
          const ptr = dv.getUint32(o + 32 + b * 4), q = o + ptr; if (!ptr || q + 28 > rec.length) continue;
          const name = str(rec, q + 1, 3);
          if (name === "VOL" && !v.lat) { v.lat = dv.getFloat32(q + 8); v.lon = dv.getFloat32(q + 12); v.h = (dv.getInt16(q + 16) + dv.getUint16(q + 18)) / 1000; }
          else if (name === "RAD") c.nyq = dv.getInt16(q + 16) / 100;
          else if ((want as string[]).includes(name)) {
            const k = NAMES[name as keyof typeof NAMES], ng = dv.getUint16(q + 8), bits = rec[q + 19]!; if (bits !== 8 || !ng || ng > 2048 || q + 28 + ng > rec.length) { v.bad++; continue; }
            const l = (c[k] ??= { first: dv.getUint16(q + 10) / 1000, gate: dv.getUint16(q + 12) / 1000, ng, scale: dv.getFloat32(q + 20), offset: dv.getFloat32(q + 24), data: new Uint8Array(c.rows * ng) });
            l.data.set(rec.subarray(q + 28, q + 28 + Math.min(ng, l.ng)), row * l.ng);
          }
        }
      }
      p += Math.max(28, step);
    }
  }
  // A direction the antenna skipped by a hair gets its neighbour's row, as long as it's only one.
  for (const { cut, seen } of by.values()) for (let r = 0; r < cut.rows; r++) if (!seen[r]) { const n = seen[(r + 1) % cut.rows] ? (r + 1) % cut.rows : seen[(r + cut.rows - 1) % cut.rows] ? (r + cut.rows - 1) % cut.rows : -1; if (n >= 0) for (const k of ["ref", "rho", "vel", "zdr"] as const) { const l = cut[k]; if (l) l.data.copyWithin(r * l.ng, n * l.ng, (n + 1) * l.ng); } }
  v.cuts = [...by.values()].map((x) => x.cut); v.ms = { bz: tb, rest: performance.now() - t00 - tb };
  return v;
}
