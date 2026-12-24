import { gunzipSync } from "node:zlib";
import { valueTable, type Level3Product } from "@/lib/pro/nexrad/level3";
import type { Site } from "../area";
import saved from "./scans.json" with { type: "json" };

/** For tests: radar files made from scratch, and small pieces of real ones (scans.json) in an otherwise empty scan. */

/** The products the map is made from: the lowest scan, the radar's classes, how alike the drops are, and the storm tops. */
export const SCAN = 153;
export const CLASSES = 165;
export const ALIKE = 161;
export const TOPS = 135;
const SHAPE = { [SCAN]: [720, 1840, 0.25], [CLASSES]: [360, 1200, 0.25], [ALIKE]: [360, 1200, 0.25], [TOPS]: [360, 346, 1] } as const;
type Code = keyof typeof SHAPE;

/** dBZ from -32 in half steps; hundredths (100 and 0 as the halves of real numbers); thousands of feet, two levels off, over 128 also with a cloud above the highest beam. */
const THRESHOLDS = { [SCAN]: [-320, 5, 254], [CLASSES]: [], [ALIKE]: [0x42c8, 0, 0, 0, 0, 255, 2], [TOPS]: [127, 1, 2, 128] };

export const levelOf = (dbz: number) => 2 * dbz + 66;

/** What a gate holds: `az` its radial's middle in degrees, `km` how far out it is. */
export type Echo = (az: number, km: number) => number;
export const NO_ECHO: Echo = () => 0;

/** `small`: a third of the scan's radials, and nothing past 220 km. For tests that need many. */
export function product(code: Code, echo: Echo, small = false): Level3Product {
  const [radials, gates, gateKm] = SHAPE[code];
  const nRadials = small ? 240 : radials;
  const nGates = small ? 220 / gateKm : gates;
  const width = 360 / nRadials;
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < nGates; g++) data[r * nGates + g] = echo((r + 0.5) * width, (g + 0.5) * gateKm);
  return {
    ...{ code, site: null, lat: 0, lon: 0, heightM: 0, time: 0, elevation: code === TOPS ? 0 : 0.5, nRadials, nGates, firstGateKm: gateKm / 2, gateKm, data },
    azStart: Float32Array.from({ length: nRadials }, (_, r) => r * width),
    azWidth: new Float32Array(nRadials).fill(width),
    // As the file has them: without a sign.
    ...valueTable(code, THRESHOLDS[code].map((v) => v & 0xffff)),
  };
}

/** A whole file, as it is in the bucket, but a small one. */
export function file(code: Code, site: Site, echo: Echo): Uint8Array {
  const p = product(code, echo, true);
  const head = 150;
  const out = new Uint8Array(head + p.nRadials * (6 + p.nGates));
  const dv = new DataView(out.buffer);
  dv.setInt16(0, code);
  dv.setInt32(20, Math.round(site.lat * 1000));
  dv.setInt32(24, Math.round(site.lon * 1000));
  dv.setInt16(58, p.elevation * 10);
  THRESHOLDS[code].forEach((v, i) => dv.setInt16(60 + i * 2, v));
  // Where the picture starts, in halfwords; then its marks, and one array of radials.
  dv.setUint32(108, 60);
  dv.setInt16(120, -1);
  dv.setInt16(122, 1);
  dv.setUint16(136, 16);
  dv.setInt16(140, p.nGates);
  dv.setInt16(148, p.nRadials);
  for (let r = 0, at = head; r < p.nRadials; r++, at += 6 + p.nGates) {
    dv.setInt16(at, p.nGates);
    dv.setInt16(at + 2, Math.round(p.azStart[r]! * 10));
    dv.setInt16(at + 4, Math.round(p.azWidth[r]! * 10));
    out.set(p.data.subarray(r * p.nGates, (r + 1) * p.nGates), at + 6);
  }
  return out;
}

type Saved = keyof typeof saved;
interface Crop {
  az: number;
  gate: number;
  gates: number;
  data: string;
}

/** A piece of a real scan with what the radar took it for and the storm tops over it, and nothing around it. */
export function realScan(name: Saved) {
  const { scan, classes, tops } = saved[name];
  const place = (code: Code, crop: Crop) => {
    const p = product(code, NO_ECHO);
    const bytes = gunzipSync(Buffer.from(crop.data, "base64"));
    const from = Math.round((crop.az * p.nRadials) / 360);
    for (let r = 0; r * crop.gates < bytes.length; r++) p.data.set(bytes.subarray(r * crop.gates, (r + 1) * crop.gates), ((from + r) % p.nRadials) * p.nGates + crop.gate);
    return p;
  };
  const above = place(TOPS, tops);
  above.table.fill(NaN);
  for (const [level, kft] of Object.entries(tops.kft)) above.table[+level] = kft;
  return { scan: place(SCAN, scan), classes: place(CLASSES, classes), tops: above };
}
