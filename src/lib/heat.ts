/**
 * Heat stress outside: the wet-bulb globe temperature (WBGT) of a forecast hour, in the sun and in the shade. It's what
 * a wet thermometer, one in a black globe and an ordinary one show together, by OSHA's formulas (Technical Manual,
 * section III, chapter 4): 0.7, 0.2 and 0.1 of them in the sun; without it 0.7 of the wet one and 0.3 of the globe.
 *
 * What the two show is worked out from the heat each takes in and gives off, as in Liljegren et al., "Modeling the Wet
 * Bulb Globe Temperature Using Standard Meteorological Measurements", J. Occup. Environ. Hyg. 5 (2008), 645-655: the
 * sizes, emissivities and albedos of the instruments and the ground below are that paper's.
 */
import type { Forecast } from "./api/open-meteo";
import { sunPosition } from "./astro/sun";
import { spellOf } from "./cold";
import { fToC } from "./weather/units";
import { todayIndex } from "./weather/view";

const KELVIN = 273.15;
const STEFAN = 5.6696e-8;
const EMITS = 0.95;
const GROUND_ALBEDO = 0.45;
const GLOBE = { across: 0.0508, albedo: 0.05 };
const WICK = { across: 0.007, long: 0.0254, albedo: 0.4 };
/** Specific heat and gas constant of dry air, J/(kg K), and the Prandtl number. */
const CP = 1003.5;
const R_AIR = 287;
const PRANDTL = CP / (CP + 1.25 * R_AIR);
const SOLAR = 1367;
/** The thermometers stand at 2 m, where the wind is less than at 10 m: by the log law over open land with a few obstacles (0.1 m). */
const WIND_AT_2M = Math.log(2 / 0.1) / Math.log(10 / 0.1);
/** Never quite still (m/s): somebody working moves. */
const STILL = 0.5;

/** hPa over water (Buck 1981). */
const vapor = (k: number) => 1.004 * 6.1121 * Math.exp((17.502 * (k - KELVIN)) / (k - 32.18));
const viscosity = (k: number) => (2.6693e-6 * Math.sqrt(28.97 * k)) / (3.617 ** 2 * (((k / 97 - 2.9) / 0.4) * -0.034 + 1.048));
const conductivity = (k: number) => (CP + 1.25 * R_AIR) * viscosity(k);
const diffusivity = (k: number, hPa: number) => (3.64e-4 * (k / Math.sqrt(132 * 647.3)) ** 2.334 * (36.4 * 218) ** (1 / 3) * (132 * 647.3) ** (5 / 12) * Math.sqrt(1 / 28.97 + 1 / 18.015) * 1e-4) / (hPa / 1013.25);

/** Where `f`, which falls as its argument rises, passes zero. */
function balance(f: (k: number) => number, low: number, high: number): number {
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (f(mid) > 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export interface HeatHour {
  tempC: number;
  /** %. */
  humidity: number;
  /** m/s at 10 m. */
  wind: number;
  /** hPa where one stands, not at sea level. */
  pressure: number;
  /** W/m² on level ground; 0 for the shade. */
  sun: number;
  /** Degrees above the horizon. */
  sunHeight: number;
}

/** °C. */
export function wbgt({ tempC, humidity, wind, pressure, sun, sunHeight }: HeatHour): number {
  const air = tempC + KELVIN;
  const damp = (Math.min(100, humidity) / 100) * vapor(air);
  const speed = Math.max(STILL, wind * WIND_AT_2M);
  const cosZenith = Math.sin((sunHeight * Math.PI) / 180);
  const top = cosZenith > 0.00873 ? SOLAR * cosZenith : 0;
  const share = top && Math.min(0.85, sun / top);
  const light = share * top;
  /** How much of the light comes straight from the sun. */
  const direct = share > 0 ? Math.max(0, Math.min(0.9, Math.exp(3 - 1.34 * share - 1.65 / share))) : 0;
  // Around somebody in the shade is something as warm as the air, not the open sky.
  const around = light > 0 ? (STEFAN * (0.575 * damp ** 0.143 + 0.999) * air ** 4) / 2 : STEFAN * air ** 4;
  const reynolds = (k: number, across: number) => (speed * ((pressure * 100) / (R_AIR * k)) * across) / viscosity(k);

  const globe = balance((k) => {
    const film = (k + air) / 2;
    const carried = ((2 + 0.6 * Math.sqrt(reynolds(film, GLOBE.across)) * PRANDTL ** 0.3333) * conductivity(film)) / GLOBE.across;
    return EMITS * (around - STEFAN * k ** 4) - carried * (k - air) + (light / 2) * (1 - GLOBE.albedo) * (light && direct * (1 / (2 * cosZenith) - 1) + 1 + GROUND_ALBEDO);
  }, air - 10, air + 50);

  const wick = balance((k) => {
    const film = (k + air) / 2;
    const carried = (0.281 * reynolds(film, WICK.across) ** 0.6 * PRANDTL ** 0.44 * conductivity(film)) / WICK.across;
    const end = (0.25 * WICK.across) / WICK.long;
    const lit = light && (1 - WICK.albedo) * light * ((1 - direct) * (1 + end) + direct * (Math.tan(Math.acos(cosZenith)) / Math.PI + end) + GROUND_ALBEDO);
    const schmidt = viscosity(film) / (((pressure * 100) / (R_AIR * film)) * diffusivity(film, pressure));
    const dried = (((313.15 - film) / 30) * -71_100 + 2.4073e6) / ((CP * 28.97) / 18.015);
    const wet = vapor(k);
    return (EMITS * (around - STEFAN * k ** 4) + lit) / carried + air - k - ((dried * (wet - damp)) / (pressure - wet)) * (PRANDTL / schmidt) ** 0.56;
  }, air - 45, air + 15);

  return light > 0 ? 0.7 * wick + 0.2 * globe + 0.1 * air - KELVIN : 0.7 * wick + 0.3 * globe - KELVIN;
}

/**
 * Sunlight (W/m²) under so much cloud (%), for a forecast without it: Haurwitz's clear sky (1945), and what clouds leave of
 * it in Open-Meteo's own hours, May to September 2026 at five US places, fitted at four and checked at the fifth. Kasten
 * and Czeplak's usual formula (1 - 0.75 c^3.4) is half as far off again: it makes a grey day too dark.
 */
export function sunlight(sunHeight: number, cloud: number): number {
  const s = Math.sin((sunHeight * Math.PI) / 180);
  return s > 0.01 ? 1098 * s * Math.exp(-0.057 / s) * (1 - 0.39 * (cloud / 100) ** 0.8) : 0;
}

/* ---------- The hours of a forecast ---------- */

/**
 * °F of WBGT from which the US military flies its red and its black flag (Navy and Marine Corps, NAVMED P-5010; the Army
 * and Air Force have the same). The NWS writes of 90 and more: "dangerous for strenuous outdoor activities".
 */
const FLAGS = { red: 88, black: 90 };
/** Below this (75 °F) it was never reached in the hours looked at, 77 °F being the coolest. */
const WARM_C = 24;
/** Heat Advisory, Extreme Heat and Excessive Heat alerts. */
export const HEAT_ALERT = /\bheat\b/i;

export interface HeatSpell {
  from: number;
  to: number;
  flag: keyof typeof FLAGS;
  /** °C of WBGT at the worst hour, in the sun and in the shade. */
  sun: number;
  shade: number;
}

/** When hard work or sport in the sun is a risk today. */
export function heatSpell(f: Forecast, now: number): HeatSpell | null {
  const { time, temp, rh, wind10, cloud, surfacePressure } = f.hourly;
  const hour = (i: number, shade = false): number | null => {
    if (temp[i] == null || rh[i] == null || wind10[i] == null || cloud[i] == null) return null;
    const sunHeight = sunPosition(new Date(time[i]! * 1000), f.lat, f.lon).altitude;
    const pressure = surfacePressure[i] ?? 1013.25 * Math.exp(-(f.elevation || 0) / 8434);
    return wbgt({ tempC: temp[i]!, humidity: rh[i]!, wind: wind10[i]!, pressure, sun: shade ? 0 : sunlight(sunHeight, cloud[i]!), sunHeight });
  };
  const least = fToC(FLAGS.red);
  const spell = spellOf(f, now, (i) => {
    // No hour cooler than this reaches it.
    const v = (temp[i] ?? -99) < WARM_C ? null : hour(i);
    return v !== null && v >= least ? v : null;
  });
  const today = f.daily.time[todayIndex(f, now) + 1];
  if (!spell || (today != null && spell.from >= today * 1000)) return null;
  const shade = time.flatMap((t, i) => (t * 1000 >= spell.from && t * 1000 < spell.to ? [hour(i, true) ?? -99] : []));
  return { from: spell.from, to: spell.to, flag: spell.worst >= fToC(FLAGS.black) ? "black" : "red", sun: spell.worst, shade: Math.max(...shade) };
}
