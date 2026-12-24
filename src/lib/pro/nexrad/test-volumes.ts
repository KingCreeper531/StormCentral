/**
 * Small pieces of real volumes for tests (`__fixtures__/volumes`): the raw
 * velocities of some tilts, cut down to a sector or thinned out. "snow" has two
 * radars' tilts around one spot, velocities (unfolded, unlike the others) and
 * reflectivity. Gzipped: the
 * length of a JSON header (4 bytes), the header with each tilt's shape, then
 * the tilts' levels one after another. Test-only.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Sweep } from "./sweep";

const KT = 1.943844;

type Head = Pick<Sweep, "lat" | "lon" | "heightM" | "time" | "elevation" | "nRadials" | "nGates" | "firstGateKm" | "gateKm"> & {
  /** One for the whole tilt, m/s; none with reflectivity. */
  nyquist?: number;
  /** Reflectivity instead of velocity. */
  dbz?: true;
  azStart: number[];
  azWidth: number;
  seconds?: number[];
};

export function readVolume(name: string): Sweep[] {
  const file = gunzipSync(readFileSync(join(__dirname, "__fixtures__", "volumes", `${name}.gz`)));
  let at = 4 + file.readUInt32BE(0);
  const heads = JSON.parse(file.toString("utf8", 4, at)) as Head[];
  const winds = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : ((l - 129) / 2) * KT));
  const echo = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : (l - 66) / 2));
  return heads.map(({ dbz, ...h }) => {
    const n = h.nRadials * h.nGates;
    const data = new Uint8Array(file.subarray(at, at + n));
    at += n;
    const nyquist = h.nyquist ? new Float32Array(h.nRadials).fill(h.nyquist * KT) : undefined;
    return { ...h, nyquist, azStart: Float32Array.from(h.azStart), azWidth: new Float32Array(h.nRadials).fill(h.azWidth), seconds: h.seconds && Float32Array.from(h.seconds), data, table: dbz ? echo : winds, special: [{ level: 1, label: "RF" }] };
  });
}
