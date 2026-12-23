/**
 * Runs the app's own radar decoder from the command line: volume records and KDP files in, the network's input
 * (120 azimuths × 240 gates × 14 channels) out, for every storm asked for. A helper for the tornado network test,
 * not part of the app.
 *
 * stdin, repeated:  u32 length, JSON { header, records: [bytes…], kdp: [bytes, bytes], cells: [{ az, rangeM }…], raw? }, then those bytes
 * stdout, repeated: u32 length, JSON { ok, why, … }, then cells × 14 × 120 × 240 float32 (NaN: nothing there)
 */
import { dealiasSweep } from "@/lib/pro/nexrad/dealias";
import { cutReader, VOLUME_HEADER, type Moment } from "@/lib/pro/nexrad/level2";
import { parseLevel3 } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, type Sweep } from "@/lib/pro/nexrad/sweep";

const AZ = 120;
const GATES = 240;
const MS_TO_KT = 1.943844;
/** The two tilts the network looks at. */
const TILTS = [0.5, 0.9];

/** The angle to ask the app's reader for: it takes the first cut within a quarter degree, so steer past a lower one close by. */
function askFor(cuts: readonly { angle: number }[], want: number): number | null {
  let best: number | null = null;
  for (const { angle } of cuts) if (best == null || Math.abs(angle - want) < Math.abs(best - want) - 1e-6) best = angle;
  if (best == null || Math.abs(best - want) > 0.3) return null;
  return cuts.some(({ angle }) => angle < best - 0.05 && best - angle <= 0.25) ? best + 0.2 : best;
}

function readCut(header: Uint8Array, records: readonly Uint8Array[], moment: Moment, angle: number) {
  const r = cutReader(header, moment, angle);
  for (const rec of records) {
    if (r.done) break;
    r.read(rec);
  }
  return r.result();
}

/** One sweep's values on a storm's grid (nearest gate). `folded`: where the radar couldn't tell (range folded) instead. */
function onGrid(s: Sweep, lut: Int32Array, az0: number, range0: number, k: number, out: Float32Array, at: number, folded: Float32Array | null, foldedAt: number) {
  const special = new Set(s.special.map((x) => x.level));
  for (let a = 0; a < AZ; a++) {
    const az = (((az0 + 0.25 + a * 0.5) % 360) + 360) % 360;
    const r = lut[Math.floor(az * 10 + 1e-6) % 3600]!;
    for (let g = 0; g < GATES; g++) {
      const i = a * GATES + g;
      const j = Math.round(((range0 + 125 + g * 250) / 1000 - s.firstGateKm) / s.gateKm);
      const level = r < 0 || j < 0 || j >= s.nGates ? 0 : s.data[r * s.nGates + j]!;
      const isSpecial = special.has(level);
      out[at + i] = isSpecial ? NaN : s.table[level]! * k;
      if (folded) folded[foldedAt + i] = isSpecial ? 1 : 0;
    }
  }
}

interface Ask {
  header: number;
  records: number[];
  kdp: number[];
  cells: { az: number; rangeM: number }[];
  /** Leave the velocity folded, as the radar sent it. */
  raw?: boolean;
}

function answer(ask: Ask, body: Uint8Array): { info: Record<string, unknown>; data: Float32Array } {
  let p = 0;
  const take = (n: number) => body.subarray(p, (p += n));
  const header = take(ask.header);
  const records = ask.records.map(take);
  const kdp = ask.kdp.map((n) => (n ? take(n) : null));
  const list = cutReader(header, "REF", null);
  for (const rec of records) {
    if (list.done) break;
    list.read(rec);
  }
  const { cuts, vcp, site, time } = list.result();
  const info: Record<string, unknown> = { ok: false, vcp, site, time };
  const none = new Float32Array(0);
  const sweeps: (Sweep | null)[] = [];
  for (const want of TILTS) {
    const angle = askFor(cuts, want);
    if (angle == null) return { info: { ...info, why: `no ${want} tilt`, cuts: cuts.map((c) => c.angle) }, data: none };
    for (const m of ["REF", "VEL", "RHO", "ZDR", "SW"] as const) {
      const c = readCut(header, records, m, angle);
      if (!c.sweep || !c.complete) return { info: { ...info, why: "more" }, data: none };
      if (c.sweep.lat) Object.assign(info, { lat: c.sweep.lat, lon: c.sweep.lon });
      if (m === "VEL") {
        (info.nyquist ??= []) as number[];
        (info.nyquist as number[]).push(c.sweep.nyquist ? c.sweep.nyquist[0]! / MS_TO_KT : 0);
      }
      sweeps.push(m === "VEL" && !ask.raw ? dealiasSweep(c.sweep) : c.sweep);
    }
  }
  const kdpSweeps = kdp.map((b) => {
    if (!b) return null;
    try {
      return parseLevel3(b);
    } catch {
      return null;
    }
  });
  Object.assign(info, { ok: true, angles: [sweeps[0]!.elevation, sweeps[5]!.elevation], kdp: kdpSweeps.map((s) => s && { code: s.code, elevation: s.elevation, time: s.time }) });
  const luts = sweeps.map((s) => azimuthIndex(s!));
  const kdpLuts = kdpSweeps.map((s) => s && azimuthIndex(s));
  const size = AZ * GATES;
  // DBZ, VEL, KDP, RHOHV, ZDR, WIDTH (two tilts each), then the two range-folded masks.
  const data = new Float32Array(ask.cells.length * 14 * size).fill(NaN);
  ask.cells.forEach(({ az, rangeM }, n) => {
    const base = n * 14 * size;
    for (let t = 0; t < 2; t++) {
      const put = (i: number, channel: number, k = 1, mask = false) => onGrid(sweeps[t * 5 + i]!, luts[t * 5 + i]!, az - 30, rangeM - 30000, k, data, base + (channel * 2 + t) * size, mask ? data : null, base + (12 + t) * size);
      put(0, 0);
      put(1, 1, 1 / MS_TO_KT, true);
      put(2, 3);
      put(3, 4);
      put(4, 5, 1 / MS_TO_KT);
      const k = kdpSweeps[t];
      if (k) onGrid(k, kdpLuts[t]!, az - 30, rangeM - 30000, 1, data, base + (4 + t) * size, null, 0);
    }
  });
  return { info, data };
}

async function main() {
  let have: Buffer[] = [];
  let size = 0;
  const chunks = process.stdin[Symbol.asyncIterator]();
  const read = async (n: number): Promise<Buffer | null> => {
    while (size < n) {
      const { value, done } = await chunks.next();
      if (done) return null;
      have.push(value as Buffer);
      size += (value as Buffer).length;
    }
    const all = have.length === 1 ? have[0]! : Buffer.concat(have);
    have = [all.subarray(n)];
    size -= n;
    return all.subarray(0, n);
  };
  const write = (b: Uint8Array) => new Promise<void>((ok) => (process.stdout.write(b) ? ok() : process.stdout.once("drain", ok)));
  for (;;) {
    const n = await read(4);
    if (!n) return;
    const head = await read(n.readUInt32LE(0));
    if (!head) return;
    const ask = JSON.parse(head.toString()) as Ask;
    const total = ask.header + ask.records.reduce((a, b) => a + b, 0) + ask.kdp.reduce((a, b) => a + b, 0);
    const got = await read(total);
    if (!got) return;
    // A copy at offset 0: the decoder makes typed views of it.
    const body = new Uint8Array(got);
    let out: { info: Record<string, unknown>; data: Float32Array };
    try {
      out = answer(ask, body);
    } catch (e) {
      out = { info: { ok: false, why: String(e) }, data: new Float32Array(0) };
    }
    const text = Buffer.from(JSON.stringify({ ...out.info, floats: out.data.length }));
    const len = Buffer.alloc(4);
    len.writeUInt32LE(text.length);
    await write(Buffer.concat([len, text]));
    if (out.data.length) await write(new Uint8Array(out.data.buffer));
  }
}

if (VOLUME_HEADER !== 24) throw new Error("The volume header changed");
void main();
