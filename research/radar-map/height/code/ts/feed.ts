/** Loads volumes one after another (two downloads ahead), unpacks, cleans and packs them. node feed.mjs <list.json> <outdir> [log.json]   list: [[key, size], ...] in order of when they were done. */
import { readVolume } from "./vol"; import { pack, save } from "./pack"; import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { gzipSync } from "node:zlib";
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const B = "https://unidata-nexrad-level2.s3.amazonaws.com/", list = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as [string, number][], dir = process.argv[3]!; mkdirSync(dir, { recursive: true });
const sizes = (process.env.SIZES ?? "1,0.5").split(",").map(Number), name = (k: string, dr: number) => `${dir}/${k.split("/").at(-1)}.${dr === 1 ? "a" : "b"}.gz`;
async function load(k: string): Promise<Uint8Array | null> { for (let i = 0; i < 4; i++) { try { const r = await fetch(B + k, { signal: AbortSignal.timeout(60000) }); if (r.status === 404 || r.status === 403) return null; if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch { /* again */ } await new Promise((r) => setTimeout(r, 1000 * (i + 1))); } return null; }
const S = { n: 0, none: 0, broken: 0, bytes: 0, read: 0, bz: 0, pack: [0, 0], packed: [0, 0], gz: [0, 0], badRecords: 0, cpu: 0, clock: 0, most: 0 }, t0 = Date.now(), c0 = cpu(); const todo = list.filter(([k]) => !existsSync(name(k, sizes.at(-1)!)));
const ahead: Promise<Uint8Array | null>[] = []; let next = 0; const AHEAD = 3;
for (let i = 0; i < todo.length; i++) {
  while (next < todo.length && next < i + AHEAD) ahead.push(load(todo[next++]![0])); const b = await ahead[i]!; ahead[i] = null as never; const k = todo[i]![0]; if (!b) { S.none++; continue; }
  try {
    let t = cpu(); const v = readVolume(b); S.read += cpu() - t; S.bz += v.ms.bz; S.badRecords += v.bad; S.bytes += b.length;
    sizes.forEach((dr, q) => { t = cpu(); const p = pack(v, { dr, reach: 300, fine: dr < 1, top: 20 }); S.pack[q]! += cpu() - t; S.packed[q]! += p.data.length; t = cpu(); const g = gzipSync(save(p), { level: 1 }); S.gz[q]! += cpu() - t; writeFileSync(name(k, dr), g); }); S.n++;
  } catch (e) { S.broken++; console.log(k, String(e).slice(0, 100)); }
  if (i % 50 === 49 || i === todo.length - 1) { S.cpu = cpu() - c0; S.clock = Date.now() - t0; S.most = process.resourceUsage().maxRSS / 1024; console.log(i + 1, "of", todo.length, JSON.stringify(S, (_, x) => (typeof x === "number" ? Math.round(x) : x))); if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify(S)); }
}
