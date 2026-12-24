/**
 * For tests: a made-up storm whose wind keeps the air's mass exactly, and
 * what a radar measures of it: every tilt of scan pattern 212, a beam a degree
 * wide, noise, falling rain, and the storm moving on while it's scanned.
 */
import { bearingDeg, destination, haversineKm, type LatLon } from "@/lib/geo";
import { gatePlaces } from "../nexrad/dealias";
import type { Sweep } from "../nexrad/sweep";
import { random } from "../nexrad/test-sweeps";
import { fallSpeed } from "./solve";

const DEG = Math.PI / 180;
const KT = 1.943844;
const THIN_KM = 9.5;
const TOP_KM = 15;

/** Where its middle is (km), how wide, how fast its air rises 7.5 km up (m/s; below zero it sinks), and how fast it turns near the ground. */
interface Cell {
  x: number;
  y: number;
  wide: number;
  up: number;
  spin: number;
}
export const CELLS: Cell[] = [
  { x: 0, y: 0, wide: 3.5, up: 32, spin: 26 },
  { x: 9, y: -7, wide: 4, up: 14, spin: 0 },
  { x: -8, y: 6, wide: 5, up: -9, spin: -8 },
];

/**
 * The wind (m/s to the east, north and up) at a place in the storm's frame, km from its middle and above the ground. With
 * density ρ and F = Σ A sin(πz/top) exp(-r²/2a): ρw = -∇²F across the ground and ρ(u, v) = ∇ dF/dz, so d(ρu)/dx +
 * d(ρv)/dy + d(ρw)/dz is zero everywhere. The turning wind and the mean wind on top don't change that.
 */
export function windAt(x: number, y: number, z: number): [number, number, number] {
  const thin = Math.exp(z / THIN_KM);
  const rise = Math.sin((Math.PI * z) / TOP_KM);
  const slope = (Math.PI / TOP_KM) * Math.cos((Math.PI * z) / TOP_KM);
  let [u, v, w] = [4 * Math.min(z, 9), 14 - Math.min(z, 9), 0];
  for (const c of CELLS) {
    const [dx, dy, a] = [x - c.x, y - c.y, c.wide * c.wide];
    const r2 = dx * dx + dy * dy;
    const g = Math.exp(-r2 / (2 * a));
    const size = (c.up * a * Math.exp(-7.5 / THIN_KM)) / 2;
    w += size * rise * g * (2 / a - r2 / (a * a)) * thin;
    const turn = c.spin * c.wide * Math.exp(0.5 - z / 7) * g;
    u += ((-dx * size * slope * g * thin) - turn * dy) / a;
    v += ((-dy * size * slope * g * thin) + turn * dx) / a;
  }
  return [u, v, w];
}

function dbzAt(x: number, y: number, z: number): number {
  let dbz = 22 - z;
  for (const c of CELLS) dbz = Math.max(dbz, 18 + 38 * Math.exp(-((x - c.x) ** 2 + (y - c.y) ** 2) / (2 * (2.6 * c.wide) ** 2)) - Math.max(0, z - 9) * 5);
  return dbz;
}

const TILTS = [0.48, 0.88, 1.32, 1.8, 2.42, 3.12, 4, 5.1, 6.42, 8, 10.02, 12.48, 15.6, 19.51];
/** Five rays for the beam's width: degrees across and up, and how much each counts. */
const RAYS = [[0, 0, 2], [0.3, 0, 1], [-0.3, 0, 1], [0, 0.3, 1], [0, -0.3, 1]] as const;

export interface Scan {
  radar: LatLon;
  km: number;
  vel: Sweep[];
  ref: Sweep[];
}

/** What a radar `km` from the storm at `bearing` measures, starting at `start`; the storm is at `center` at `at` and moves by `motion` (m/s). */
export function scanStorm(center: LatLon, bearing: number, km: number, at: number, start: number, motion: { east: number; north: number }, seed: number): Scan {
  const chance = random(seed);
  const noise = () => Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance());
  const radar = destination(center, bearing, km);
  const back = bearingDeg(center, radar);
  const toward = bearingDeg(radar, center);
  const [rx, ry] = [haversineKm(radar, center) * Math.sin(back * DEG), haversineKm(radar, center) * Math.cos(back * DEG)];
  const wide = Math.min(180, Math.atan2(32, km) / DEG + 2);
  const vel: Sweep[] = [], ref: Sweep[] = [];
  TILTS.forEach((elevation, t) => {
    const step = t < 3 ? 0.5 : 1;
    const nRadials = Math.round((2 * wide) / step);
    const nGates = Math.min(1192, Math.ceil((km + 32) / 0.25));
    const base = {
      ...radar, heightM: 0, time: start, elevation, nRadials, nGates, firstGateKm: 2.125, gateKm: 0.25, special: [{ level: 1, label: "RF" }],
      azStart: Float32Array.from({ length: nRadials }, (_, i) => (toward - wide + i * step + 720) % 360), azWidth: new Float32Array(nRadials).fill(step),
      seconds: Float32Array.from({ length: nRadials }, (_, i) => 18 + t * 19 + i * 0.035),
    };
    const winds = new Uint16Array(nRadials * nGates);
    const echo = new Uint8Array(nRadials * nGates);
    const { ground, height } = gatePlaces(base);
    for (let r = 0; r < nRadials; r++) {
      const seconds = (start - at) / 1000 + base.seconds[r]!;
      const [mx, my] = [(motion.east * seconds) / 1000, (motion.north * seconds) / 1000];
      for (let g = Math.max(0, Math.floor((km - 34) / 0.25)); g < nGates; g++) {
        let sum = 0, weight = 0, rays = 0;
        for (const [across, up, counts] of RAYS) {
          const az = (base.azStart[r]! + step / 2 + across + back + 180 - toward) * DEG;
          const [x, y, z] = [rx + ground[g]! * Math.sin(az) - mx, ry + ground[g]! * Math.cos(az) - my, height[g]! + (2.125 + g * 0.25) * up * DEG];
          if (z < 0 || z > TOP_KM) continue;
          const [u, v, w] = windAt(x, y, z);
          const dbz = dbzAt(x, y, z);
          const slope = (elevation + up) * DEG + ground[g]! / ((4 / 3) * 6371.0088);
          const power = counts * 10 ** (dbz / 10);
          sum += power * (Math.cos(slope) * (u * Math.sin(az) + v * Math.cos(az)) + Math.sin(slope) * (w - fallSpeed(dbz, z)));
          weight += power;
          rays += counts;
        }
        const dbz = weight ? 10 * Math.log10(weight / rays) : -1;
        if (dbz < 0) continue;
        echo[r * nGates + g] = Math.min(255, Math.round(dbz * 2) + 66);
        winds[r * nGates + g] = Math.round((sum / weight + noise()) * 100) + 32768;
      }
    }
    // This radar measures any wind without folding it.
    vel.push({ ...base, nyquist: new Float32Array(nRadials).fill(327 * KT), data: winds, table: Float32Array.from({ length: 65536 }, (_, l) => (l < 2 ? NaN : ((l - 32768) / 100) * KT)) });
    ref.push({ ...base, data: echo, table: Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : (l - 66) / 2)) });
  });
  return { radar, km, vel, ref };
}
