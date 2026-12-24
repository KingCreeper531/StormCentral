/** What NOAA's files don't give, worked out from what they do. Each formula with its source. */
import { sunPosition } from "../src/lib/astro/sun";

const F = (c: number) => c * 1.8 + 32;
const C = (f: number) => (f - 32) / 1.8;

/** Relative humidity (%) from temperature and dew point (°C): Magnus formula, constants of Alduchov and Eskridge (1996). */
export function humidity(t: number, dew: number): number {
  const vapour = (x: number) => Math.exp((17.625 * x) / (243.04 + x));
  return Math.min(100, (100 * vapour(Math.min(dew, t))) / vapour(t));
}

/** What it feels like (°C), as the National Weather Service works it out: wind chill (2001) up to 50 °F, heat index (Rothfusz 1990) from 80 °F. */
export function feelsLike(t: number, rh: number, wind: number): number {
  const f = F(t);
  const mph = wind * 2.23694;
  if (f <= 50) {
    if (mph <= 3) return t;
    const v = mph ** 0.16;
    return C(Math.min(f, 35.74 + 0.6215 * f - 35.75 * v + 0.4275 * f * v));
  }
  const simple = 0.5 * (f + 61 + (f - 68) * 1.2 + rh * 0.094);
  if (f < 80 || (simple + f) / 2 < 80) return t;
  let hi = -42.379 + 2.04901523 * f + 10.14333127 * rh - 0.22475541 * f * rh - 0.00683783 * f * f - 0.05481717 * rh * rh + 0.00122874 * f * f * rh + 0.00085282 * f * rh * rh - 0.00000199 * f * f * rh * rh;
  if (rh < 13 && f <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(f - 95)) / 17);
  else if (rh > 85 && f <= 87) hi += ((rh - 85) / 10) * ((87 - f) / 5);
  return C(hi);
}

/** The pressure (hPa) at a height (m) from that at sea level: the standard atmosphere's lapse of 6.5 °C a kilometre from the temperature there. */
export const pressureAt = (msl: number, height: number, t: number) => msl * (1 - (0.0065 * height) / (t + 0.0065 * height + 273.15)) ** 5.257;

/**
 * The UV index: Madronich's (2007) for a clear sky, from the sun's height and the ozone (Dobson units), 6 % more for each
 * kilometre up, less under clouds as Kasten and Czeplak (1980) found for sunshine.
 */
export function uvIndex(time: number, lat: number, lon: number, height: number, ozone: number, cloud: number): number {
  const up = Math.sin((sunPosition(new Date(time * 1000), lat, lon).altitude * Math.PI) / 180);
  if (up <= 0) return 0;
  return 12.5 * up ** 2.42 * (ozone / 300) ** -1.23 * (1 + (0.06 * height) / 1000) * (1 - 0.75 * (cloud / 100) ** 3.4);
}

/** Wind at a height from those at 10 and 80 m: the power law, with the exponent the two give. */
export function windAt(height: number, at10: number, at80: number): number {
  if (!(at10 > 0.5)) return at80;
  const power = Math.min(0.6, Math.max(0, Math.log(at80 / at10) / Math.log(8)));
  return at80 * (height / 80) ** power;
}
