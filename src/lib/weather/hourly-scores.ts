/**
 * Per-hour mode scores shared by the UI and the alert engine, so a custom
 * alert ("bite index above 70") goes by the number the Angler mode shows (what
 * the gauges say comes from lib/water-here). Only Android's check while the
 * app is closed has no gauges, and says that it estimated the water. Pure: no
 * Intl, no DOM; it also runs in the Android background runner.
 */
import type { Forecast } from "../api/open-meteo";
import { solunarForecast, type SolunarForecast, type SolunarPeriod } from "../astro/solunar";
import { sunPosition } from "../astro/sun";
import { skyPhase, sunCrossings } from "../astro/sun-day";
import { estimateCeiling, estimateWaterTempC } from "../science/atmosphere";
import { tendencyAt } from "../science/pressure";
import type { Translator } from "../i18n/core";
import { biteIndex, droneFlyability, type BiteIndex, type DroneProfile, type ScoreResult } from "../science/scores";
import { windAtHeight, type WindSample } from "../science/wind";
import { mean } from "../numbers";
import { currentHourIndex } from "./view";
import { hourRange } from "./day-view";
import { fallsIn } from "./hour-row";

/** Heights (m) with model wind levels. */
export const WIND_LEVELS = [10, 80, 120, 180] as const;

/** Wind profile at hour `i` (levels with missing data are skipped). */
export function windProfileAt(f: Forecast, i: number): WindSample[] {
  const speeds = [f.hourly.wind10, f.hourly.wind80, f.hourly.wind120, f.hourly.wind180];
  const dirs = [f.hourly.dir10, f.hourly.dir80, f.hourly.dir120, f.hourly.dir180];
  return WIND_LEVELS.flatMap((h, k) => {
    const s = speeds[k]![i];
    const d = dirs[k]![i];
    return s != null && d != null ? [{ heightM: h, speedMs: s, dirDeg: d }] : [];
  });
}

/** Hours from the nearest sunrise or sunset. */
export function hoursFromSunEvent(t: number, events: readonly number[]) {
  return events.length ? Math.min(...events.map((e) => Math.abs(e - t))) / 3_600_000 : 99;
}

export interface FlyabilityInputs {
  altitudeM: number;
  profile: DroneProfile;
  lat: number;
  lon: number;
  /** Planetary Kp for the hour; null when nobody could say, left out when it isn't asked about. */
  kp?: number | null;
  /** Satellites above the 10° mask, the same way. */
  satellitesVisible?: number | null;
  /** Language of the factor text; English when omitted. */
  t?: Translator;
}

/** UAV flyability for hour `i`, plus the intermediate values the UAV mode charts. */
export function flyabilityAt(f: Forecast, i: number, o: FlyabilityInputs) {
  const t = f.hourly.time[i]! * 1000;
  const prof = windProfileAt(f, i);
  const atAlt = windAtHeight(prof, o.altitudeM);
  // Missing gusts or rain chances (some models have none) stay unknown: a caution, not calm.
  const gust = f.hourly.gust10[fallsIn(f, i)] ?? null;
  // Up there it gusts as far above the wind as it does near the ground. On Iowa State's two 120 m towers (2017 and 2018,
  // 23,664 hours) that's 0.7 m/s off on average; growing the gust as much as the wind grows was 2.3 off, nearly always too high.
  const ground = prof.find((p) => p.heightM === WIND_LEVELS[0]);
  const gustAtAlt = gust != null && atAlt && ground ? Math.max(gust, atAlt.speedMs + Math.max(0, gust - ground.speedMs)) : gust;
  const [low, mid, high, all] = [f.hourly.cloudLow[i], f.hourly.cloudMid[i], f.hourly.cloudHigh[i], f.hourly.cloud[i]];
  // Without the layers (the National Weather Service, Environment Canada) all there's to know is that few clouds make no ceiling: null then,
  // for unknown. So is a layer that's missing under the lowest one with a ceiling: it could be the ceiling.
  const ceiling =
    [low, mid, high].some((x, k, l) => x == null && !l.slice(0, k).some((y) => y != null && y >= 50)) && !(all != null && all < 50)
      ? null
      : estimateCeiling({ tempC: f.hourly.temp[i] ?? 15, dewPointC: f.hourly.dewPoint[i] ?? 5, lowPct: low ?? 0, midPct: mid ?? 0, highPct: high ?? 0 });
  const result: ScoreResult = droneFlyability(
    {
      windAtAltitudeMs: atAlt?.speedMs ?? null,
      // The National Weather Service, which stands in for Open-Meteo, has no wind above the ground.
      windEstimated: !prof.some((p) => p.heightM > WIND_LEVELS[0]) && o.altitudeM > WIND_LEVELS[0],
      gustMs: gustAtAlt,
      precipProbPct: f.hourly.precipProb[fallsIn(f, i)] ?? null,
      precipMm: f.hourly.precip[fallsIn(f, i)] ?? 0,
      weatherCode: f.hourly.code[fallsIn(f, i)] ?? null,
      visibilityM: f.hourly.visibility[i] ?? null,
      ceilingM: ceiling ? ceiling.baseM : "unknown",
      flightAltitudeM: o.altitudeM,
      tempC: f.hourly.temp[i] ?? null,
      kp: o.kp,
      skyPhase: skyPhase(sunPosition(new Date(t + 1_800_000), o.lat, o.lon).altitude),
      satellitesVisible: o.satellitesVisible,
    },
    o.profile,
    o.t,
  );
  return { t, prof, atAlt, gustAtAlt, ceiling, result };
}

export interface AnglerModel {
  solunar: SolunarForecast;
  hours: { i: number; t: number; bite: BiteIndex }[];
  waterTemp: number | null;
  waterTempIsEstimate: boolean;
}

/** Bite index for the next `count` hours (the Angler mode's model). */
export function anglerModel(
  f: Forecast,
  now: number,
  lat: number,
  lon: number,
  /** `t`: language of the bite reasons; English when omitted. */
  opts: { count?: number; gaugeWaterTempC?: number | null; flowChange24h?: number | null; t?: Translator } = {},
): AnglerModel {
  const solunar = solunarForecast(new Date(now - 2 * 3_600_000), 30, lat, lon);
  const sunEvents = sunCrossings(new Date(now - 3_600_000), 30, lat, lon, -0.833).map((c) => c.time.getTime());
  const i0 = currentHourIndex(f, now);
  const airMean = mean(f.hourly.temp.slice(Math.max(0, i0 - 24), i0 + 1));
  const gaugeTemp = opts.gaugeWaterTempC ?? null;
  const waterTemp = gaugeTemp ?? (Number.isFinite(airMean) ? estimateWaterTempC(airMean) : null);
  const inPeriod = (t: number, kind: SolunarPeriod["kind"]) => solunar.periods.some((p) => p.kind === kind && t >= p.start.getTime() && t <= p.end.getTime());

  const hours = hourRange(f, now, opts.count ?? 24).idx.map((i) => {
    const t = f.hourly.time[i]! * 1000;
    const bite = biteIndex({
      tendency: tendencyAt(f.hourly.pressureMsl, i),
      inMajorPeriod: inPeriod(t + 1_800_000, "major"),
      inMinorPeriod: inPeriod(t + 1_800_000, "minor"),
      solunarDayRating: solunar.dayRating,
      hoursFromSunEvent: hoursFromSunEvent(t + 1_800_000, sunEvents),
      cloudPct: f.hourly.cloud[i] ?? null,
      windMs: f.hourly.wind10[i] ?? null,
      waterTempC: waterTemp,
      weatherCode: f.hourly.code[fallsIn(f, i)] ?? null,
      flowChange24h: opts.flowChange24h ?? null,
    }, opts.t);
    return { i, t, bite };
  });
  return { solunar, hours, waterTemp, waterTempIsEstimate: gaugeTemp == null };
}
