/** Plays the hour as a server would live it: volumes come in when they ended, every STEP seconds the whole country is worked out again where something changed.
 *  node replay.mjs <plain|stormy> <a|b> <first s> <last s> <step s> [seconds whose maps are kept, comma separated] */
import { load, type Pack } from "./pack"; import { RULE, inReach, type Env, type Box } from "./cube"; import { tab, lists, plain, stormy, type Tab, type Out } from "./fast"; import { existsSync, readFileSync, writeFileSync } from "node:fs"; import { gunzipSync, gzipSync } from "node:zlib";
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const [eng, ext, a0, a1, st, keep] = process.argv.slice(2), dr = ext === "a" ? 1 : 0.5, step = ext === "a" ? 0.01 : 0.005, size = ext === "a" ? 256 : 512, COLS = 7000 / (ext === "a" ? 1 : 0.5), ROWS = 3500 / (ext === "a" ? 1 : 0.5), kept = new Set((keep ?? "").split(",").filter(Boolean).map(Number));
const raw = readFileSync("../data/env_2025051703.bin"), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), env: Env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245000), m20: f.subarray(245000) };
const rule = { ...RULE, reach: +(process.env.REACH ?? 250) }, list = JSON.parse(readFileSync("../data/hour.json", "utf8")) as [string, number, number][];
const now = new Map<string, { p: Pack; t: Tab }>(); let next = 0; const S = { cycles: 0, volumes: 0, load: 0, tab: 0, lists: 0, join: 0, zip: 0, bytes: 0, blocks: 0, skipped: 0, worst: 0, most: 0, packMB: 0 };
const boxes: Box[] = []; for (let y = 0; y < ROWS; y += size) for (let x = 0; x < COLS; x += size) boxes.push({ north: 55 - y * step, west: -130 + x * step, step, rows: Math.min(size, ROWS - y), cols: Math.min(size, COLS - x) });
const swath = new Uint8Array(ROWS * COLS);
for (let T = +a0!; T <= +a1!; T += +st!) {
  const fresh = new Set<string>(); let t = cpu();
  for (; next < list.length && list[next]![2] <= T; next++) { const k = list[next]![0].split("/").at(-1)!, file = `../data/hour/${k}.${ext}.gz`; if (!existsSync(file)) continue; const p = load(gunzipSync(readFileSync(file))); if (!p.el.length) continue; const u = cpu(), tb = tab(p, rule); S.tab += cpu() - u; S.load -= cpu() - u; now.set(k.slice(0, 4), { p, t: tb }); fresh.add(k.slice(0, 4)); S.volumes++; }
  S.load += cpu() - t; const c0 = cpu(), all = [...now.values()], map = kept.has(T) ? { comp: new Uint8Array(ROWS * COLS), top: new Uint8Array(ROWS * COLS), mesh: new Uint8Array(ROWS * COLS) } : null;
  const todo: { b: Box; pick: Int32Array }[] = []; for (const b of boxes) { const R = inReach(b, all as never) as unknown as typeof all; if (!R.length) continue; if (!map && !R.some((r) => fresh.has(r.p.site))) { S.skipped++; continue; } todo.push({ b, pick: Int32Array.from(R, (r) => all.indexOf(r)) }); }
  t = cpu(); const l = lists(all); S.lists += cpu() - t; S.blocks += todo.length;
  const done = (b: Box, o: Out) => {
    const u = cpu(), N = b.rows * b.cols, mesh = new Uint8Array(N), top = new Uint8Array(N); for (let i = 0; i < N; i++) { if (o.shi[i]) mesh[i] = Math.min(255, Math.round(2.54 * Math.sqrt(o.shi[i]!))); top[i] = o.tops[i * 4]!; }
    for (const x of [o.comp, top, mesh, o.vil]) S.bytes += gzipSync(x, { level: 1 }).length;
    const y0 = Math.round((55 - b.north) / step), x0 = Math.round((b.west + 130) / step); for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) { const i = y * b.cols + x, j = (y0 + y) * COLS + x0 + x; if (mesh[i]! > swath[j]!) swath[j] = mesh[i]!; if (map) { map.comp[j] = o.comp[i]!; map.top[j] = top[i]!; map.mesh[j] = mesh[i]!; } }
    zip += cpu() - u;
  };
  let zip = 0; t = cpu(); if (eng === "stormy") stormy(todo, l, dr, env, 5, done); else for (const { b, pick } of todo) done(b, plain(b, l, pick, dr, env, 5)); S.join += cpu() - t - zip; S.zip += zip;
  S.cycles++; const c = cpu() - c0; if (T > +a0!) S.worst = Math.max(S.worst, c); S.most = process.resourceUsage().maxRSS / 1024; S.packMB = all.reduce((s, r) => s + r.p.data.length + r.t.part.byteLength + r.t.column.length + r.t.gate.byteLength, 0) / 1e6;
  if (map) for (const k of ["comp", "top", "mesh"] as const) writeFileSync(`../data/map_${ext}_${T}_${k}.gz`, gzipSync(map[k], { level: 1 }));
  console.log(T, "radars", now.size, "new", fresh.size, "cycle", c.toFixed(0), "ms", JSON.stringify(S, (_, x) => (typeof x === "number" ? Math.round(x) : x)));
}
writeFileSync(`../data/swath_${ext}_${eng}.gz`, gzipSync(swath, { level: 1 })); writeFileSync(`../data/replay_${ext}_${eng}.json`, JSON.stringify(S));
