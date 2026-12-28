/** Reading a sweep under a point. */
import { type Sweep, R_EARTH_KM, KA, DEG, slantRange, azimuthIndex } from "./sweep";

/** The other way: how far along the ground (km) a gate at `slantKm` is. */
export function groundRange(slantKm: number, elevDeg: number): number {
  const e = elevDeg * DEG;
  return KA * Math.atan2(slantKm * Math.cos(e), KA + slantKm * Math.sin(e));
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
