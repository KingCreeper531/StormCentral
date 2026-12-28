/**
 * Unfolds the lowest velocity tilt of radar volumes in three ways (dealias.ts on main) and puts NOAA's own unfolded velocity
 * (Level III) of the same scan on the same gates. Reads lines of JSON { volume, guide, out } from the file named first.
 * Build on a checkout of main: esbuild unfold.ts --bundle --platform=node --format=cjs --alias:@=<main>/src
 *
 * out: u32 header length, JSON, then radials × gates each of i16 raw (0.01 m/s, -32768 none), i16 guide, u8 reflectivity + 33
 * (0 none), i8 folds: old (dealiasSweep), one (unfoldSweep), volume (unfoldVolume); radials sorted by azimuth.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dealiasSweep, unfoldSweep, unfoldVolume } from "@/lib/pro/nexrad/dealias";
import { parseLevel2Volume } from "@/lib/pro/nexrad/level2";
import { parseLevel3 } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, type Sweep } from "@/lib/pro/nexrad/sweep";

const KT = 1.943844;
const GATES = 592; // to 150 km

const value = (s: Sweep, r: number, g: number) => (r < 0 || g < 0 || g >= s.nGates ? NaN : s.table[s.data[r * s.nGates + g]!]!);
const plain = (s: Sweep): Sweep => {
  const table = Float32Array.from(s.table);
  for (const x of s.special) if (x.level < table.length) table[x.level] = NaN;
  return { ...s, table };
};

function one(volume: string, guide: string, out: string) {
  let file: Uint8Array = readFileSync(volume);
  if (file[0] === 0x1f && file[1] === 0x8b) file = gunzipSync(file);
  file = new Uint8Array(file);
  const vel = parseLevel2Volume(file, "VEL").sweeps;
  const raw = vel[0]!;
  const ref = plain(parseLevel2Volume(file, "REF").sweeps[0]!);
  const time = <T>(f: () => T): [T, number] => {
    const t = performance.now();
    const x = f();
    return [x, Math.round(performance.now() - t)];
  };
  const [old, tOld] = time(() => dealiasSweep(raw));
  const [single, tOne] = time(() => unfoldSweep(raw));
  const [all, tAll] = time(() => unfoldVolume(vel)[0]!);
  const l3 = plain(parseLevel3(new Uint8Array(readFileSync(guide))));
  const centre = Float64Array.from({ length: raw.nRadials }, (_, r) => (raw.azStart[r]! + raw.azWidth[r]! / 2 + 360) % 360);
  const order = [...centre.keys()].sort((a, b) => centre[a]! - centre[b]!);
  const [refAt, l3At] = [azimuthIndex(ref), azimuthIndex(l3)];
  const n = order.length * GATES;
  const v = new Int16Array(n).fill(-32768);
  const w = new Int16Array(n).fill(-32768);
  const z = new Uint8Array(n);
  const folds = [old, single, all].map(() => new Int8Array(n));
  const sweeps = [raw, old, single, all].map(plain);
  order.forEach((r, i) => {
    const vn = raw.nyquist![r]!;
    const bin = Math.floor(centre[r]! * 10) % 3600;
    for (let g = 0; g < GATES; g++) {
      const at = i * GATES + g;
      const x = value(sweeps[0]!, r, g);
      const km = raw.firstGateKm + g * raw.gateKm;
      const e = value(ref, refAt[bin]!, Math.round((km - ref.firstGateKm) / ref.gateKm));
      if (e === e) z[at] = Math.max(1, Math.min(255, Math.round(e + 33)));
      if (x !== x) continue;
      v[at] = Math.round((x / KT) * 100);
      const h = value(l3, l3At[bin]!, Math.round((km - l3.firstGateKm) / l3.gateKm));
      if (h === h) w[at] = Math.round((h / KT) * 100);
      folds.forEach((f, k) => (f[at] = Math.round((value(sweeps[k + 1]!, r, g) - x) / (2 * vn))));
    }
  });
  const head = Buffer.from(JSON.stringify({ volume, radials: order.length, gates: GATES, first: raw.firstGateKm, gate: raw.gateKm, tilts: vel.length, elevation: raw.elevation, guideWidth: l3.azWidth[0], guideElevation: l3.elevation, nyquist: order.map((r) => +(raw.nyquist![r]! / KT).toFixed(3)), azimuth: order.map((r) => +centre[r]!.toFixed(2)), ms: [tOld, tOne, tAll] }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  writeFileSync(out, Buffer.concat([size, head, Buffer.from(v.buffer), Buffer.from(w.buffer), Buffer.from(z.buffer), ...folds.map((f) => Buffer.from(f.buffer))]));
}

for (const l of readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean)) {
  const j = JSON.parse(l) as { volume: string; guide: string; out: string };
  try {
    one(j.volume, j.guide, j.out);
  } catch (e) {
    console.log(JSON.stringify({ ...j, why: String(e).slice(0, 200) }));
  }
}
