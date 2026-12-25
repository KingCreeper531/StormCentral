/**
 * The app's own velocity unfolding (unfoldSweep in dealias.ts on main) as a helper process for recipe.py.
 *
 * stdin, repeated: u16 radials, u16 gates, f32 first gate km, f32 elevation, f32 Nyquist velocity per radial (m/s), u8 level per gate
 * (0 none, else 129 + 2 × m/s). stdout, repeated: i8 folds per gate. Radials lie evenly around the circle from north, gates 250 m apart.
 *
 * Built on a checkout of main (commit in unfold.txt):
 *   esbuild unfold.ts --bundle --minify --platform=node --format=cjs --alias:@=<main>/src --outfile=unfold.cjs
 */
import { unfoldSweep } from "@/lib/pro/nexrad/dealias";
import type { Sweep } from "@/lib/pro/nexrad/sweep";

const KT = 1.943844;
const table = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : ((l - 129) / 2) * KT));

function folds(n: number, g: number, first: number, elevation: number, nyq: Float32Array, data: Uint8Array): Int8Array {
  const width = 360 / n;
  const s: Sweep = {
    lat: 40, lon: -95, heightM: 300, time: 0, elevation, nRadials: n, nGates: g, firstGateKm: first, gateKm: 0.25,
    azStart: Float32Array.from({ length: n }, (_, i) => i * width), azWidth: new Float32Array(n).fill(width),
    data, table, special: [{ level: 0, label: "" }, { level: 1, label: "" }], nyquist: nyq.map((v) => v * KT),
  };
  const u = unfoldSweep(s);
  const out = new Int8Array(n * g);
  for (let r = 0; r < n; r++) for (let i = r * g; i < (r + 1) * g; i++) if (data[i]! > 1) out[i] = Math.round((u.table[u.data[i]!]! - table[data[i]!]!) / (2 * s.nyquist![r]!));
  return out;
}

async function main() {
  let have = Buffer.alloc(0);
  for await (const c of process.stdin) {
    have = Buffer.concat([have, c as Buffer]);
    while (have.length >= 12) {
      const n = have.readUInt16LE(0), g = have.readUInt16LE(2), size = 12 + 4 * n + n * g;
      if (have.length < size) break;
      const nyq = Float32Array.from({ length: n }, (_, i) => have.readFloatLE(12 + 4 * i));
      let out: Int8Array;
      try {
        out = folds(n, g, have.readFloatLE(4), have.readFloatLE(8), nyq, new Uint8Array(have.subarray(12 + 4 * n, size)));
      } catch {
        out = new Int8Array(n * g).fill(-128);
      }
      process.stdout.write(Buffer.from(out.buffer));
      have = have.subarray(size);
    }
  }
}
void main();
