/**
 * NWS warnings carry a machine-readable storm motion line. api.weather.gov
 * sends it with signed decimal "lat,lon" pairs:
 *   "2026-12-21T19:25:00-00:00...storm...308DEG...28KT...41.19,-111.93 40.94,-112.22"
 * and the warning text itself (TIME...MOT...LOC) in hundredths of a degree
 * with west longitude positive:
 *   "2024-05-21T21:47:00-00:00...storm...239DEG...36KT...4153 9178 4136 9213"
 * Both give the direction the storm moves FROM and its speed in knots. We
 * turn it into a projected track and an ETA for the user's location.
 */
import type { StormMotion } from "../api/types";
import { bearingDeg, destination, haversineKm, interpolate, type LatLon } from "../geo";

const RE = /^(\S+?)\.\.\.[^.]+\.\.\.(\d{1,3})DEG\.\.\.(\d{1,3})KT\.\.\.([-\d.,\s]+)$/;
const DECIMAL_PAIR = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;

/** The line's points as [lon, lat], from either form; empty when any part of it isn't one. */
function parsePoints(text: string): [number, number][] {
  const words = text.trim().split(/\s+/);
  const out: [number, number][] = [];
  if (words[0]?.includes(",")) {
    for (const w of words) {
      const m = DECIMAL_PAIR.exec(w);
      if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) return [];
      out.push([Number(m[2]), Number(m[1])]);
    }
    return out;
  }
  if (!words.every((w) => /^\d+$/.test(w))) return [];
  for (let i = 0; i + 1 < words.length; i += 2) {
    // Longitudes are west-positive; values > 180 encode the far-west Pacific.
    const west = Number(words[i + 1]) / 100;
    out.push([west > 180 ? 360 - west : -west, Number(words[i]) / 100]);
  }
  return out;
}

export function parseEventMotion(text: string | null | undefined): StormMotion | null {
  if (!text) return null;
  const m = RE.exec(text.trim());
  if (!m) return null;
  const positions = parsePoints(m[4]!);
  if (!positions.length) return null;
  return {
    time: m[1]!,
    headingDeg: (Number(m[2]) + 180) % 360,
    speedKt: Number(m[3]),
    positions,
  };
}

/** Gaps in a line of storms are filled with a point at least this often. */
const LINE_STEP_KM = 8;

/**
 * Several points mean a line of storms, not separate ones, and they can be
 * 50 km apart: the same line with points in between, so a place its middle
 * is heading for counts as in its path.
 */
export function alongLine(positions: StormMotion["positions"]): LatLon[] {
  const points = positions.map(([lon, lat]) => ({ lat, lon }));
  return points.flatMap((p, i) => {
    const next = points[i + 1];
    if (!next) return [p];
    const n = Math.max(1, Math.ceil(haversineKm(p, next) / LINE_STEP_KM));
    return Array.from({ length: n }, (_, k) => interpolate(p, next, k / n));
  });
}

const RAD = Math.PI / 180;

/**
 * Minutes until the storm reaches `p` (null if it's moving away or will pass
 * more than `corridorKm` to either side).
 */
export function stormEta(motion: StormMotion, p: LatLon, corridorKm = 15, now = Date.now()): number | null {
  if (motion.speedKt <= 0) return null;
  const kmPerMin = (motion.speedKt * 1.852) / 60;
  const elapsed = Math.max(0, (now - Date.parse(motion.time)) / 60_000) || 0;
  let best: number | null = null;
  for (const at of alongLine(motion.positions)) {
    const start = destination(at, motion.headingDeg, kmPerMin * elapsed);
    const d = haversineKm(start, p);
    const brg = bearingDeg(start, p);
    const off = ((brg - motion.headingDeg + 540) % 360) - 180;
    const along = d * Math.cos(off * RAD);
    const cross = Math.abs(d * Math.sin(off * RAD));
    if (along < 0 || cross > corridorKm) continue;
    const eta = along / kmPerMin;
    if (best === null || eta < best) best = eta;
  }
  return best;
}
