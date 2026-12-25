/**
 * The debris sign: a tornado's debris is odd in shape and tumbles, so it echoes strongly but unevenly (low correlation),
 * right at a strong rotation. Rain, hail and birds can do one of these, seldom all of them at one place.
 *
 * Not to be shown (DEBRIS_HOLDS): the limits picked on 79 cases were counted on 119 others, and 35 of 58 signs were false
 * while 2 of 59 tornadoes had one (trial-3d/rotation/RESULT.md).
 */
import { alignTo, centres, worth } from "../nexrad/polar";
import { groundRange, type Sweep } from "../nexrad/sweep";

const DEG = Math.PI / 180;

export interface DebrisLimits {
  /** Correlation under this. */
  correlation: number;
  /** Reflectivity from this, dBZ. */
  echo: number;
  /** The rotation's strength in the same scan from this, m/s. */
  speed: number;
  /** Joined gates of at least this area, square km. */
  area: number;
  /** Not further from the radar than this, miles: there the beam is too wide and too high. */
  within: number;
}

/** Picked on the choosing part (trial-3d/rotation/settings.json). */
export const DEBRIS: DebrisLimits = { correlation: 0.8, echo: 40, speed: 20, area: 2, within: 40 };

/** Whether the rule may be used for what people read. It failed its count. */
export const DEBRIS_HOLDS = false;

/** Whether a rotation of this strength (m/s), this far from the radar (km), with this area of `debrisArea` has the debris sign. */
export const hasDebris = (speed: number, km: number, area: number, l: DebrisLimits = DEBRIS): boolean => speed >= l.speed && area >= l.area && km <= l.within * 1.609344;

/** How near to the rotation it has to be, km. */
export const DEBRIS_KM = 3;
/** Under this, correlation is noise or no weather at all. */
const NOISE = 0.2;

/** The largest joined area (square km) of low correlation in strong echo within 3 km of a place (km east and north of the radar). */
export function debrisArea(corr: Sweep, echo: Sweep, at: { x: number; y: number }, limits: Pick<DebrisLimits, "correlation" | "echo">): number {
  const { nRadials: R, nGates: G } = corr;
  const az = centres(corr), d = Math.hypot(at.x, at.y), to = Math.atan2(at.x, at.y) / DEG;
  const span = d > DEBRIS_KM ? Math.asin(DEBRIS_KM / d) / DEG + 1 : 180;
  const rows = [...az.keys()].map((r) => ({ r, off: ((az[r]! - to + 540) % 360) - 180 })).filter((q) => Math.abs(q.off) <= span).sort((a, b) => a.off - b.off);
  const g0 = Math.max(0, Math.floor((d - DEBRIS_KM - 1 - corr.firstGateKm) / corr.gateKm)), g1 = Math.min(G - 1, Math.ceil((d + DEBRIS_KM + 1 - corr.firstGateKm) / corr.gateKm));
  const W = g1 - g0 + 1;
  if (!rows.length || W < 1 || R < 1) return 0;
  const cc = worth(corr), z = worth(echo), under = alignTo(echo, corr);
  const hit = new Uint8Array(rows.length * W);
  rows.forEach(({ r }, i) => {
    const q = under.radial[r]!;
    for (let g = g0; g <= g1; g++) {
      const c = cc[corr.data[r * G + g]!]!, j = under.gate[g]!;
      if (!(c >= NOISE && c < limits.correlation) || q < 0 || j < 0 || !(z[echo.data[q * echo.nGates + j]!]! >= limits.echo)) continue;
      const km = groundRange(corr.firstGateKm + g * corr.gateKm, corr.elevation), a = az[r]! * DEG;
      if (Math.hypot(km * Math.sin(a) - at.x, km * Math.cos(a) - at.y) <= DEBRIS_KM) hit[i * W + g - g0] = 1;
    }
  });
  let best = 0;
  for (let k = 0; k < hit.length; k++) {
    if (hit[k] !== 1) continue;
    let area = 0;
    const todo = [k];
    hit[k] = 2;
    while (todo.length) {
      const c = todo.pop()!, i = Math.floor(c / W), g = c % W;
      area += corr.gateKm * (corr.firstGateKm + (g + g0) * corr.gateKm) * (corr.azWidth[rows[i]!.r] ?? 1) * DEG;
      for (const [di, dg] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const a = i + di, b = g + dg;
        if (a >= 0 && a < rows.length && b >= 0 && b < W && hit[a * W + b] === 1) (hit[a * W + b] = 2), todo.push(a * W + b);
      }
    }
    if (area > best) best = area;
  }
  return best;
}
