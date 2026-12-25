/** What a weather radar's beam covers at a distance: how wide it is, and how high its lowest edge is above the radar. */
import { R_EARTH_KM, slantRange } from "../nexrad/sweep";

const DEG = Math.PI / 180;
/** Half-power width of a WSR-88D beam, degrees. */
export const BEAM_DEG = 0.95;
/** The lowest tilt of most radars, degrees. A few look lower. */
export const LOWEST_DEG = 0.5;
export const KM_PER_MILE = 1.609344;
export const FT_PER_KM = 3280.84;

/** Height (km) above the radar at `groundKm`, for a beam at `deg`, with the usual bending in air (4/3 earth). */
export function heightAbove(groundKm: number, deg: number): number {
  const a = (4 / 3) * R_EARTH_KM;
  const r = slantRange(groundKm, deg);
  return Math.sqrt(r * r + a * a + 2 * r * a * Math.sin(deg * DEG)) - a;
}

export interface Beam {
  /** Across the beam, km. */
  widthKm: number;
  /** Its middle and its lower edge above the radar, km. The edge isn't under the ground. */
  middleKm: number;
  bottomKm: number;
}

export function beamAt(groundKm: number, deg = LOWEST_DEG): Beam {
  return {
    widthKm: slantRange(groundKm, deg) * BEAM_DEG * DEG,
    middleKm: heightAbove(groundKm, deg),
    bottomKm: Math.max(0, heightAbove(groundKm, deg - BEAM_DEG / 2)),
  };
}
