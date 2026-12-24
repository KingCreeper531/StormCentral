/** For tests: the storm of the approved example, cut out of the real scan (Goodland, Kansas, May 17, 2019, 22:26 UTC). */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Sweep } from "../nexrad/sweep";

/** Reflectivity and unfolded velocity between 10° and 72° from the radar, 47 to 161 km out. */
export function goodland(): { ref: Sweep; vel: Sweep } {
  const file = gunzipSync(readFileSync(new URL("./__fixtures__/KGLD20190517_222652_storm.gz", import.meta.url)));
  const line = file.indexOf("\n");
  type Head = Omit<Sweep, "azStart" | "azWidth" | "data" | "table" | "nyquist"> & { azStart: number[]; azWidth: number[] };
  const heads = JSON.parse(file.subarray(0, line).toString()) as Head[];
  let at = line + 1;
  const take = (n: number) => new Uint8Array(file.subarray(at, (at += n)));
  const tables = heads.map(() => new Float32Array(take(256 * 4).buffer));
  const [ref, vel] = heads.map((h, i): Sweep => ({ ...h, azStart: Float32Array.from(h.azStart), azWidth: Float32Array.from(h.azWidth), table: tables[i]!, data: take(h.nRadials * h.nGates) }));
  return { ref: ref!, vel: vel! };
}
