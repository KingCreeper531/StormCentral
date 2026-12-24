/**
 * One radar sweep (a single elevation of one moment) in a compact,
 * transferable form, plus the beam geometry to find the gate under a lat/lon
 * (the GPU layer, sweep-layer.ts, does the same per pixel).
 *
 * Shared by the Level II and Level III decoders, the decoding worker, the
 * map layer and the cursor readout on the main thread.
 */

import { scaleColor, type ValueScale } from "../scales";

export interface Sweep {
  /** Radar location (degrees) and antenna height above sea level (m). */
  lat: number;
  lon: number;
  heightM: number;
  /** Volume scan start, epoch ms. */
  time: number;
  /** Elevation angle, degrees (0 for products that aren't tied to one, like VIL). */
  elevation: number;
  nRadials: number;
  nGates: number;
  /** Range to the centre of the first gate and gate spacing, km (slant range). */
  firstGateKm: number;
  gateKm: number;
  /** Start azimuth and width of each radial, degrees clockwise from north. */
  azStart: Float32Array;
  azWidth: Float32Array;
  /** Level II: when each radial was measured, seconds after `time`. */
  seconds?: Float32Array;
  /** Raw levels, radial-major (nRadials × nGates). */
  data: Uint8Array | Uint16Array;
  /** Raw level → physical value; NaN where there's no data. */
  table: Float32Array;
  /** Raw levels with a meaning instead of a value, e.g. range folded. */
  special: { level: number; label: string }[];
  /** Level II velocity: each radial's Nyquist velocity, in the table's unit (see dealias.ts). */
  nyquist?: Float32Array;
}

export const R_EARTH_KM = 6371.0088;
/** 4/3 effective earth radius for standard beam refraction. */
const KA = (4 / 3) * R_EARTH_KM;
const DEG = Math.PI / 180;

/** Slant range (km) to the point `groundKm` along the ground, for a beam at `elevDeg` (4/3-earth model). */
export function slantRange(groundKm: number, elevDeg: number): number {
  const phi = groundKm / KA;
  const c = Math.cos(elevDeg * DEG + phi);
  return c <= 0 ? Infinity : (KA * Math.sin(phi)) / c;
}

/** The other way: how far along the ground (km) a gate at `slantKm` is. */
export function groundRange(slantKm: number, elevDeg: number): number {
  const e = elevDeg * DEG;
  return KA * Math.atan2(slantKm * Math.cos(e), KA + slantKm * Math.sin(e));
}

/** Gaps between radials up to this many 0.1° bins (rounding, a dropped radial or two) are filled from their neighbours. */
const MAX_GAP_BINS = 15;

/**
 * Azimuth (0.1° bins) → radial index (-1: no data), so every pixel's lookup is
 * one array read. Narrow gaps are filled half from each side; wider ones (a
 * sweep still being scanned, a dropout) stay empty rather than smear the
 * nearest radial across them.
 */
export function azimuthIndex(s: Pick<Sweep, "nRadials" | "azStart" | "azWidth">): Int32Array {
  const lut = new Int32Array(3600).fill(-1);
  for (let i = 0; i < s.nRadials; i++) {
    const start = Math.round(s.azStart[i]! * 10);
    const width = Math.max(1, Math.min(MAX_GAP_BINS, Math.round(s.azWidth[i]! * 10)));
    if (!Number.isFinite(start)) continue;
    for (let k = 0; k < width; k++) lut[(((start + k) % 3600) + 3600) % 3600] = i;
  }
  // Walk the circle from a filled bin, so no gap wraps past the start.
  const first = lut.findIndex((v) => v >= 0);
  if (first < 0) return lut;
  for (let k = 0; k < 3600; ) {
    const i = (first + k) % 3600;
    if (lut[i] !== -1) {
      k++;
      continue;
    }
    let len = 0;
    while (len < 3600 && lut[(i + len) % 3600] === -1) len++;
    if (len <= MAX_GAP_BINS) {
      const before = lut[(i + 3599) % 3600]!;
      const after = lut[(i + len) % 3600]!;
      for (let j = 0; j < len; j++) lut[(i + j) % 3600] = j < len / 2 ? before : after;
    }
    k += len;
  }
  return lut;
}

/** Ground distance (km) and bearing (deg) from the radar to a point. */
export function polarOf(s: Pick<Sweep, "lat" | "lon">, lat: number, lon: number): { km: number; az: number } {
  const p1 = s.lat * DEG;
  const p2 = lat * DEG;
  const dl = (lon - s.lon) * DEG;
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const km = 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
  const az = (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / DEG + 360) % 360;
  return { km, az };
}

/** The raw level under a point, or -1 outside the sweep. */
export function levelAt(s: Sweep, lat: number, lon: number, azLut = azimuthIndex(s)): number {
  const { km, az } = polarOf(s, lat, lon);
  const gate = Math.floor((slantRange(km, s.elevation) - s.firstGateKm) / s.gateKm + 0.5);
  if (gate < 0 || gate >= s.nGates) return -1;
  const r = azLut[Math.floor(az * 10) % 3600]!;
  return r < 0 ? -1 : s.data[r * s.nGates + gate]!;
}

/** Max ground range covered by the sweep, km. */
export function maxRangeKm(s: Pick<Sweep, "firstGateKm" | "gateKm" | "nGates" | "elevation">): number {
  const slant = s.firstGateKm + s.gateKm * s.nGates;
  return slant * Math.cos(s.elevation * DEG);
}

/** Colour every raw level through a value → colour function (levels with no value stay clear). */
export function levelColors(table: Float32Array, color: (value: number) => [number, number, number] | null): Uint8Array {
  const out = new Uint8Array(table.length * 4);
  for (let i = 0; i < table.length; i++) {
    const v = table[i]!;
    if (Number.isNaN(v)) continue;
    const c = color(v);
    if (!c) continue;
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** A sweep's colour per raw level on a scale, range-folded gates in the scale's flag colour. */
export function sweepColors(sweep: Pick<Sweep, "table" | "special">, scale: ValueScale & { clearBelow?: boolean }): Uint8Array {
  const colors = levelColors(sweep.table, (v) => scaleColor(scale, v));
  const rf = scale.special?.[0];
  if (rf) {
    const n = parseInt(rf.color.slice(1), 16);
    for (const sp of sweep.special) colors.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], sp.level * 4);
  }
  return colors;
}
