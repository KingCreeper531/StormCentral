/**
 * Small pieces of real volumes for tests (`__fixtures__/volumes`): the raw
 * velocities of some tilts, cut down to a sector or thinned out. Gzipped: the
 * length of a JSON header (4 bytes), the header with each tilt's shape, then
 * the tilts' levels one after another. Test-only.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Sweep } from "./sweep";

const KT = 1.943844;

type Head = Pick<Sweep, "lat" | "lon" | "heightM" | "time" | "elevation" | "nRadials" | "nGates" | "firstGateKm" | "gateKm"> & {
  /** One for the whole tilt, m/s. */
  nyquist: number;
  azStart: number[];
  azWidth: number;
};

export function readVolume(name: string): Sweep[] {
  const file = gunzipSync(readFileSync(join(__dirname, "__fixtures__", "volumes", `${name}.gz`)));
  let at = 4 + file.readUInt32BE(0);
  const heads = JSON.parse(file.toString("utf8", 4, at)) as Head[];
  const table = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : ((l - 129) / 2) * KT));
  return heads.map((h) => {
    const n = h.nRadials * h.nGates;
    const data = new Uint8Array(file.subarray(at, at + n));
    at += n;
    return { ...h, nyquist: new Float32Array(h.nRadials).fill(h.nyquist * KT), azStart: Float32Array.from(h.azStart), azWidth: new Float32Array(h.nRadials).fill(h.azWidth), data, table, special: [{ level: 1, label: "RF" }] };
  });
}
