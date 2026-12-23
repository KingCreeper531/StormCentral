/**
 * Normalized rotation (NROT) from Level II velocity: azimuthal shear scaled
 * by how much shear counts as significant at that range, so one number reads
 * the same near the radar and far from it.
 *
 *  1. Median filter. Each gate takes the median of its 3 × 3 neighbourhood
 *     (3 radials × 3 gates, valid gates only); gates with no data stay empty
 *     (nothing is filled in). One noisy gate can't make a couplet.
 *  2. Azimuthal shear, by the linear least-squares derivative (LLSD) of
 *     Smith and Elmore (2004): over a patch around each gate (5 × 5 gates and
 *     radials, 9 × 9 for 0.5° super-resolution data) the velocity is fitted
 *     with a plane u ≈ a + b·s + c·d, s the distance across the beam (range ×
 *     angle off the centre radial) and d along it, by least squares over the
 *     valid gates. b is the azimuthal shear (s⁻¹), positive when velocity
 *     increases clockwise: cyclonic rotation in the northern hemisphere. The
 *     radial term keeps convergence or divergence in a lopsided patch out of
 *     it. Where the patch has gaps (under half its gates, or too few across
 *     the beam for a fit) the shear falls back to the nearest valid gate on
 *     each side at the same range: Δu / (range × Δangle).
 *  3. Normalisation. NROT = shear / T(r), with T(r) = T0 / (1 + r/R0),
 *     T0 = 0.0175 s⁻¹ and R0 = 40 km: 0.010 s⁻¹ at 30 km, 0.005 s⁻¹ at
 *     100 km, 0.0029 s⁻¹ at 200 km. The patch spans a fixed angle (about
 *     4.5–5°), so its width grows with range (2.4 km at 30 km, 7.9 km at
 *     100 km), and the beam broadens with it (about 1° wide): once they're
 *     wider than a vortex, its shear is spread over the patch and reads
 *     weaker roughly as 1/r. A mesocyclone 4 km across with 40 kt rotational
 *     velocity (20 m/s each way) reads about 1.0 at both 30 and 100 km on
 *     this curve. Near the radar T levels off at T0, where a patch only a few
 *     hundred metres wide would otherwise turn velocity noise into large
 *     shear. So NROT runs about −5 to +5: 1 is significant rotation (a
 *     moderate mesocyclone), 2.5 extreme (a tight, strong vortex, often a
 *     tornado), negative values anticyclonic.
 *
 * The curve is our own calibration from those vortex sizes (MRMS treats
 * low-level azimuthal shear above about 0.01 s⁻¹ as notable), not any
 * other program's. Gates without velocity have no NROT, and neither do
 * gates within 5 km of the radar: there the patch is only 100–200 m across,
 * so a 1 m/s wobble or ground clutter reads as extreme rotation.
 *
 * The first two steps are written in Stormy: `stormy/kernels/rotation.stormy`.
 */
import { rotation } from "@/lib/stormy/kernels/rotation";
import { clockwise } from "./dealias";
import { encodeSweep, gateValues, type Grid } from "./polar";
import type { Sweep } from "./sweep";

const MS_PER_KT = 1 / 1.943844;
const DEG = Math.PI / 180;

export const SHEAR_T0 = 0.0175;
export const SHEAR_R0_KM = 40;
/** No NROT this close to the radar, km (see the top of this file). */
export const NROT_MIN_KM = 5;
/** The NROT the encoded sweep holds: ±8 in 0.01 steps (the colours stop at ±5). */
export const NROT_LIMIT = 8;

/** The azimuthal shear (s⁻¹) that counts as NROT 1 at `km` from the radar. */
export const shearThreshold = (km: number) => SHEAR_T0 / (1 + Math.max(0, km) / SHEAR_R0_KM);

/** Half the LLSD patch, in radials and gates: 9 × 9 for 0.5° super-resolution data, 5 × 5 otherwise. */
export const patchHalf = (g: Pick<Grid, "nRadials" | "azWidth">) => {
  const w = [...g.azWidth.slice(0, 32)].sort((a, b) => a - b)[Math.min(15, g.nRadials >> 1)] ?? 1;
  return w <= 0.75 ? 4 : 2;
};

/** Each gate's median over 3 radials × 3 gates (valid gates only); empty gates stay NaN. */
export function median3x3(v: Float32Array, nRadials: number, nGates: number, prev: Int32Array, next: Int32Array): Float32Array {
  const out = new Float32Array(v.length);
  rotation.run((stormy) => stormy.median({ data: v, radials: nRadials, gates: nGates, next, prev }, out));
  return out;
}

/** The shear at each gate, times what 1 s⁻¹ is `worth` there (NaN for nothing). "nrot" smooths the wind with the median first. */
function slopes(job: "shear" | "nrot", wind: Float32Array, grid: Grid, half: number, worth: Float64Array): Float32Array {
  const { prev, next, centre } = clockwise(grid);
  const out = new Float32Array(grid.nRadials * grid.nGates);
  rotation.run((stormy) => stormy[job]({ data: wind, radials: grid.nRadials, gates: grid.nGates, next, prev }, centre, grid.azWidth, grid.firstGateKm, grid.gateKm, half, worth, out));
  return out;
}

/**
 * Azimuthal shear (s⁻¹, cyclonic positive) of velocities `u` (m/s) on a
 * sweep's grid by LLSD over a (2·half + 1)² patch, with the gate-pair
 * fallback where the patch has gaps (see the top of this file). NaN where a
 * gate has no velocity or no neighbour on either side.
 */
export const azimuthalShear = (u: Float32Array, grid: Grid, half = patchHalf(grid)): Float32Array => slopes("shear", u, grid, half, new Float64Array(grid.nGates).fill(1));

/** NROT per gate of a velocity sweep (knots), on its own grid (see the top of this file). */
export function nrotField(vel: Sweep): Float32Array {
  // What a shear of 1 s⁻¹ is worth at each gate.
  const worth = Float64Array.from({ length: vel.nGates }, (_, g) => {
    const km = (vel.firstGateKm + g * vel.gateKm) * Math.cos(vel.elevation * DEG);
    return km < NROT_MIN_KM ? NaN : 1 / shearThreshold(km);
  });
  return slopes("nrot", gateValues(vel, MS_PER_KT), vel, patchHalf(vel), worth);
}

/** NROT values as a sweep on `grid` (±NROT_LIMIT in 0.01 steps). */
export const nrotSweep = (grid: Grid, nrot: Float32Array): Sweep => encodeSweep(grid, nrot, -NROT_LIMIT, NROT_LIMIT, 0.01);
