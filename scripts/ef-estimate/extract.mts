/* eslint-disable @typescript-eslint/no-explicit-any -- a one-off measuring script, not part of the app */
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, appendFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { parseLevel2, isPacked, recordSize, unpackRecord, VOLUME_HEADER, type Moment } from "@/lib/pro/nexrad/level2";
import { unfoldSweep } from "@/lib/pro/nexrad/dealias";
import { nrotField } from "@/lib/pro/nexrad/nrot";
import { debris } from "@/lib/pro/nexrad/derive";
import { gateValues, centres } from "@/lib/pro/nexrad/polar";
import { polarOf, slantRange, type Sweep } from "@/lib/pro/nexrad/sweep";
import { NEXRAD_SITES } from "@/lib/radar/sites";
const [, , W, part, parts, limit] = process.argv as string[];
const OUT = `${W}/patches`; mkdirSync(OUT, { recursive: true });
const site = new Map(NEXRAD_SITES.map((s) => [s[0], { lat: s[3], lon: s[4], heightM: s[5] }]));
const B = "https://unidata-nexrad-level2.s3.amazonaws.com";
async function get(url: string): Promise<Uint8Array> {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(90000) }); if (r.ok) return new Uint8Array(await r.arrayBuffer()); if (r.status === 404) throw Object.assign(new Error("404"), { stop: 1 }); throw new Error(`${r.status}`); }
    catch (e: any) { if (e.stop || i >= 4) throw e; await new Promise((d) => setTimeout(d, 1500 * 2 ** i)); }
  }
}
const lists = new Map<string, Promise<{ key: string; t: number }[]>>();
function list(icao: string, day: string) {
  const k = `${day}/${icao}`; let p = lists.get(k);
  if (!p) lists.set(k, (p = (async () => {
    const x = new TextDecoder().decode(await get(`${B}/?list-type=2&prefix=${day}/${icao}/`));
    return [...x.matchAll(/<Key>([^<]+)<\/Key>/g)].flatMap((m) => { const q = /(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)(_V\d\d)?(\.gz)?$/.exec(m[1]!); return q ? [{ key: m[1]!, t: Date.UTC(+q[1]!, +q[2]! - 1, +q[3]!, +q[4]!, +q[5]!, +q[6]!) / 1000 }] : []; });
  })()));
  return p;
}
/** The volume as plain messages, sorted by elevation number. */
function split(raw: Uint8Array) {
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
  const head = raw.subarray(0, VOLUME_HEADER);
  const recs: Uint8Array[] = [];
  if (!isPacked(raw)) recs.push(raw.subarray(VOLUME_HEADER));
  else { const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let p = VOLUME_HEADER; p + 4 <= raw.length; ) { const s = recordSize(dv, p); p += 4; if (!s || p + s > raw.length) break; const u = unpackRecord(raw.subarray(p, p + s)); if (u) recs.push(u); p += s; } }
  const meta: Uint8Array[] = []; const el = new Map<number, Uint8Array[]>(); const angle = new Map<number, number>();
  for (const rec of recs) { const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    for (let p = 0; p + 28 <= rec.length; ) { const hw = dv.getUint16(p + 12); const type = hw ? rec[p + 15]! : 0; let n = 2432;
      if (hw === 65535) n = ((dv.getUint16(p + 24) << 16) | dv.getUint16(p + 26)) + 12; else if (hw && (type === 31 || type === 29)) n = 12 + 2 * hw;
      n = Math.max(28, n); const m = rec.subarray(p, p + n);
      if (type === 31 && p + 60 <= rec.length) { const e = rec[p + 28 + 22]!; if (!el.has(e)) { el.set(e, []); angle.set(e, dv.getFloat32(p + 28 + 24)); } el.get(e)!.push(m); } else if (type === 5) meta.push(m);
      p += n; } }
  const file = (e: number) => Object.assign(Buffer.concat([head, ...meta, ...el.get(e)!]), { at31: 24 + meta.reduce((n, m) => n + m.length, 0) + 28, ang: angle.get(e)! });
  return { els: [...el.keys()].sort((a, b) => a - b), angle, file };
}
/** The single cut in `f`, found by its angle in the scan pattern (null angle in `cuts` list falls back to the radials' own). */
const cut = (f: Uint8Array, m: Moment, s: any): Sweep | null => { const e = f[(f as any).at31 + 22]!; const list = parseLevel2(f, m, null, { site: s }).cuts; const a = list[e - 1]?.angle ?? (f as any).ang; return parseLevel2(f, m, a, { site: s }).sweep; };
const SCALE: Record<string, number> = { VEL: 50, RAW: 50, NROT: 1000, REF: 10, RHO: 10000, ZDR: 100, SW: 100 };
function patch(s: Sweep, v: Float32Array, km: number, az: number, R: number, name: string) {
  const c = centres(s); const span = km > R ? (Math.asin(R / km) * 180) / Math.PI : 180;
  const rs = [...c.keys()].map((r) => [r, ((c[r]! - az + 540) % 360) - 180] as const).filter((x) => Math.abs(x[1]) <= span).sort((a, b) => a[1] - b[1]);
  const g0 = Math.max(0, Math.floor((km - R - s.firstGateKm) / s.gateKm)), g1 = Math.min(s.nGates, Math.ceil((km + R - s.firstGateKm) / s.gateKm));
  if (!rs.length || g1 <= g0) return null;
  const d = new Int16Array(rs.length * (g1 - g0)); const k = SCALE[name]!; let i = 0;
  for (const [r] of rs) for (let g = g0; g < g1; g++) { const x = v[r * s.nGates + g]!; d[i++] = x === x ? Math.max(-32000, Math.min(32000, Math.round(x * k))) : -32768; }
  return { h: { name, nr: rs.length, ng: g1 - g0, r0: s.firstGateKm + g0 * s.gateKm, dr: s.gateKm, az: rs.map((x) => +(c[x[0]]!).toFixed(2)), el: s.elevation, k }, d };
}
const evs = (JSON.parse(readFileSync(`${W}/events.json`, "utf8")) as any[]).filter((_, i) => i % +parts! === +part!).slice(0, limit ? +limit : undefined);
/** Where the tornado is at `t`. */
function at(path: number[][], t: number) { if (t <= path[0]![0]!) return path[0]!.slice(1); for (let i = 1; i < path.length; i++) { const a = path[i - 1]!, b = path[i]!; if (t <= b[0]!) { const f = b[0]! > a[0]! ? (t - a[0]!) / (b[0]! - a[0]!) : 1; return [a[1]! + f * (b[1]! - a[1]!), a[2]! + f * (b[2]! - a[2]!)]; } } return path.at(-1)!.slice(1); }
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10).replaceAll("-", "/");
let bytes = 0;
async function one(ev: any) {
  const fn = `${OUT}/${ev.id}.bin.gz`; if (existsSync(fn)) return;
  const t0 = ev.path[0][0], t1 = ev.path.at(-1)[0];
  let icao = "", vols: { key: string; t: number }[] = [];
  for (const [r, km] of ev.radars) { if (km > 160) break; if (!site.has(r)) continue;
    const all = (await Promise.all([...new Set([day(t0 - 900), day(t0), day(t1), day(t1 + 300)])].map((d) => list(r, d)))).flat().sort((a, b) => a.t - b.t);
    vols = all.filter((v, i) => v.t <= t1 + 180 && (all[i + 1]?.t ?? v.t + 360) >= t0 - 180 && v.t > t0 - 900);
    if (vols.length) { icao = r; break; } }
  const heads: any[] = []; const blobs: Int16Array[] = [];
  // Very long tracks: at most 14 volumes, evenly.
  if (vols.length > 14) { const n = vols.length; vols = Array.from({ length: 14 }, (_, i) => vols[Math.round((i * (n - 1)) / 13)]!); }
  const s = site.get(icao);
  const raws = await Promise.all(vols.map((v) => get(`${B}/${v.key}`).catch(() => null)));
  for (let vi = 0; vi < vols.length; vi++) { const raw = raws[vi]; if (!raw) continue; bytes += raw.length;
    try {
      const v = split(raw); if (!v.els.length) continue;
      const low = Math.min(...v.els.map((e) => v.angle.get(e)!)); let surv: Uint8Array | null = null; const seen = new Set<number>();
      for (const e of v.els) { const a = v.angle.get(e)!; const f = v.file(e);
        if (a > 20) continue;
        const lowest = a < low + 0.25;
        if (lowest) {
          const rho = cut(f, "RHO", s); if (rho) surv = f;
          const raw0 = cut(f, "VEL", s); if (!raw0) continue;
          const mid = raw0.time / 1000 + (raw0.seconds?.[raw0.nRadials >> 1] ?? 0); if (mid < t0 - 180 || mid > t1 + 180) continue;
          const [la, lo] = at(ev.path, mid); const p = polarOf(raw0, la!, lo!); const km = slantRange(p.km, raw0.elevation);
          const un = unfoldSweep(raw0); const nv = nrotField(un); const blocks: any[] = [];
          const add = (sw: Sweep | null, name: string, val?: Float32Array) => { if (!sw) return; const q = patch(sw, val ?? gateValues(sw), km, p.az, 20, name); if (q) { blocks.push(q.h); blobs.push(q.d); } };
          add(un, "VEL"); add(raw0, "RAW"); add(un, "NROT", nv); add(cut(f, "SW", s), "SW");
          let areas: any[] = [];
          if (surv) { const m = { ref: cut(surv, "REF", s), rho: cut(surv, "RHO", s), zdr: cut(surv, "ZDR", s) }; add(m.ref, "REF"); add(m.rho, "RHO"); add(m.zdr, "ZDR");
            if (m.ref && m.rho && m.zdr) areas = debris({ ref: m.ref, rho: m.rho, zdr: m.zdr, sw: cut(f, "SW", s), nrot: { grid: un, values: nv } }).areas.map((x) => { const q = polarOf(raw0, x.lat, x.lon); return { km: q.km, az: q.az, bins: x.bins, area: x.areaKm2, nrot: x.nrot }; }); }
          heads.push({ kind: "low", vol: vi, el: raw0.elevation, t: mid, km: p.km, az: p.az, nyq: raw0.nyquist?.[0] ?? null, areas, blocks });
        } else { const key = Math.round(a * 5); if (seen.has(key)) continue; const rho = cut(f, "RHO", s); if (!rho) continue; seen.add(key);
          const mid = rho.time / 1000 + (rho.seconds?.[rho.nRadials >> 1] ?? 0); if (mid < t0 - 180 || mid > t1 + 300) continue;
          const [la, lo] = at(ev.path, mid); const p = polarOf(rho, la!, lo!); const km = slantRange(p.km, rho.elevation);
          if (km * Math.sin((rho.elevation * Math.PI) / 180) + (km * km) / 17000 > 9) continue;
          const blocks: any[] = []; for (const [sw, n] of [[cut(f, "REF", s), "REF"], [rho, "RHO"], [cut(f, "ZDR", s), "ZDR"]] as const) { if (!sw) continue; const q = patch(sw, gateValues(sw), km, p.az, 12, n); if (q) { blocks.push(q.h); blobs.push(q.d); } }
          heads.push({ kind: "up", vol: vi, el: rho.elevation, t: mid, km: p.km, az: p.az, blocks }); }
      }
    } catch (e: any) { appendFileSync(`${W}/errors.log`, `${ev.id} ${vols[vi]!.key} ${e.stack?.split("\n").slice(0, 3).join(" ")}\n`); }
  }
  const h = Buffer.from(JSON.stringify({ id: ev.id, icao, vols: vols.length, sweeps: heads })); const n = Buffer.alloc(4); n.writeUInt32LE(h.length);
  writeFileSync(fn + ".tmp", gzipSync(Buffer.concat([n, h, ...blobs.map((b) => Buffer.from(b.buffer))]), { level: 4 })); renameSync(fn + ".tmp", fn);
}
const T = Date.now(); let n = 0;
for (const ev of evs) { try { await one(ev); } catch (e: any) { appendFileSync(`${W}/errors.log`, `${ev.id} EVENT ${e.message}\n`); } if (++n % 25 === 0) console.log(part, n, evs.length, (bytes / 1e9).toFixed(1) + "GB", ((Date.now() - T) / 1000).toFixed(0) + "s"); }
console.log("done", part, n);
