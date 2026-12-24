import { readVolume } from "./vol"; import { pack, save } from "./pack"; import { block, tables, RULE, type Env } from "./cube"; import { readFileSync, writeFileSync } from "node:fs"; import { gzipSync } from "node:zlib";
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const raw = readFileSync("../data/env_2025051703.bin"), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), env: Env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245000), m20: f.subarray(245000) };
const v = readVolume(new Uint8Array(readFileSync("../tmp/w.bin")));
for (const [dr, fine, step] of [[1, false, 0.01], [0.5, true, 0.005]] as const) for (let k = 0; k < 3; k++) {
  let t = cpu(); const p = pack(v, { dr, reach: 300, fine, top: 20 }); const a = cpu() - t; t = cpu(); const tb = tables(p, RULE); const b = cpu() - t; t = cpu(); const n = Math.round(4 / step), o = block({ north: 39, west: -85, step, rows: n, cols: n }, [{ p, t: tb }], env, RULE); const c = cpu() - t;
  if (k === 2) { const mesh = o.shi.reduce((m, x) => Math.max(m, x), 0); console.log(dr, "pack ms", a.toFixed(0), "MB", (p.data.length / 1e6).toFixed(2), "gz", (gzipSync(save(p), { level: 1 }).length / 1e6).toFixed(2), "tables", b.toFixed(0), "block", c.toFixed(0), "ms cells", o.cells, "of", n * n, "MESH in", ((2.54 * Math.sqrt(mesh)) / 25.4).toFixed(2), "comp max", Math.max(...o.comp.subarray(0, 100000)) / 2 - 33, "top18", o.top18.reduce((m, x) => Math.max(m, x), 0) / 10); }
}
