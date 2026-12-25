import { RAD, altitude, azimuth, siderealTime, sunCoords, toDays } from "./core";

export interface SunPosition {
  /** Degrees above the horizon (geometric, no refraction). */
  altitude: number;
  /** Degrees clockwise from north. */
  azimuth: number;
}

export function sunPosition(date: Date, lat: number, lon: number): SunPosition {
  const lw = RAD * -lon;
  const phi = RAD * lat;
  const d = toDays(date);
  const c = sunCoords(d);
  const H = siderealTime(d, lw) - c.ra;
  return {
    altitude: altitude(H, phi, c.dec) / RAD,
    azimuth: (azimuth(H, phi, c.dec) / RAD + 180 + 360) % 360,
  };
}

export type SkyPhase = "night" | "astronomical" | "nautical" | "civil" | "golden" | "day";
