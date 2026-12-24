/**
 * The best match for most of Europe: temperatures mixed from ECMWF's model (IFS), its AI model (AIFS) and Germany's ICON,
 * with Open-Meteo's best match, which gives one national model at a time there and switches between them.
 *
 * Only temperatures (with what goes by them: feels-like and humidity). Rain, wind, sky and icons stay the best match's:
 * heavy rain wasn't caught more often by a mix. The numbers were fitted on 10 February to 25 November 2026 at about 230
 * airports (research/europe-forecast). They are for places without measurements of their own.
 *
 * Off for everybody until it has been checked again: see `europe`.
 */
import type { Forecast, RawBlock, RawForecast } from "./api/forecast-shape";
import { mixBy, type Blend, type Mix, type Rules } from "./us-mix";

/** The switch. While it's off nothing more is asked for, and nothing changes. */
export const europe = { on: false };

/** Open-Meteo's names, in the order of `SHARES`. */
export const EUROPE_MODELS = ["icon_seamless", "ecmwf_aifs025_single", "ecmwf_ifs"] as const;

type Series = (number | null)[];
const HOUR = 3600;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** How much ICON, AIFS and IFS count in the blend, by whole days from now. ICON ends after a week. */
const SHARES: readonly (readonly [number, number, number])[] = [
  [0.65, 0.2, 0.15],
  [0.65, 0.2, 0.15],
  [0.45, 0.35, 0.2],
  [0.4, 0.45, 0.15],
  [0.4, 0.45, 0.15],
  [0.25, 0.5, 0.25],
  [0.25, 0.5, 0.25],
  [0, 0.75, 0.25],
];

/** The blended temperature for each hour (°C); null where fewer than two of the models have one. */
function blended(models: readonly Series[], time: readonly number[], now: number): Series {
  return time.map((t, i) => {
    const w = SHARES[Math.min(SHARES.length - 1, Math.max(0, Math.floor((t - now) / (24 * HOUR))))]!;
    let sum = 0;
    let weight = 0;
    let n = 0;
    models.forEach((m, k) => {
      const v = m[i];
      if (!isNum(v)) return;
      n++;
      sum += w[k]! * v;
      weight += w[k]!;
    });
    return n >= 2 && weight > 0 ? sum / weight : null;
  });
}

const temp = (nbm: number, base: number, add: number): Mix => ({ nbm, base, add });
const ASIS: Mix = { nbm: 0, base: 1, add: 0 };
/** By days ahead, today first; days 8 and 9 use the seventh's and weren't tested. In °C. */
const HIGHS = [temp(0.632, 0.368, 0.417), temp(0.747, 0.253, 0.447), temp(0.749, 0.251, 0.552), temp(0.85, 0.15, 0.691), temp(0.932, 0.068, 0.714), temp(0.942, 0.058, 0.707), temp(0.902, 0.098, 0.774), temp(0.777, 0.223, 0.669)];
const LOWS = [temp(0.575, 0.425, -0.724), temp(0.721, 0.279, -0.863), temp(0.672, 0.328, -0.929), temp(0.78, 0.22, -0.992), temp(0.858, 0.142, -1.042), temp(0.939, 0.061, -0.933), temp(0.943, 0.057, -1.007), temp(0.742, 0.258, -0.734)];
const nth = (days: readonly Mix[], ahead: number) => days[Math.min(days.length - 1, Math.max(0, ahead))]!;

/** How much the best match counts in an hour: all of it now, as its newest run knows the weather best, then less. [hours ahead, share] */
const HOURS: readonly (readonly [number, number])[] = [[0, 1], [3, 0.5], [9, 0.35], [18, 0.2], [48, 0.2], [60, 0.1], [96, 0.1], [120, 0], [160, 0], [176, 0.25]];
export function baseShare(ahead: number): number {
  const k = HOURS.findIndex(([h]) => ahead <= h);
  if (k === 0) return 1;
  if (k < 0) return HOURS[HOURS.length - 1]![1];
  const [h0, s0] = HOURS[k - 1]!;
  const [h1, s1] = HOURS[k]!;
  return s0 + ((s1 - s0) * (ahead - h0)) / (h1 - h0);
}

/** Highs high up weren't nearer for the first days (above 1,000 m: 1 to 4 % at most, within chance), so they fade back to the best match's. */
const HIGH_UP = { from: 750, to: 1250, days: 2 };

/**
 * A mix pulls towards the middle. From 36 °C in the best match that fades out, and from 38 °C a high is never shown lower
 * than the best match's, so a day of 40 °C isn't hidden. Chosen on the
 * same days it was measured on (June to 6 October 2026, research/europe-forecast): count it again on summer 2027's.
 */
const HEAT = { from: 36, whole: 38 };

const rules = (elevation: number): Rules => ({
  step: (ahead) => ({ high: nth(HIGHS, ahead), low: nth(LOWS, ahead), wind: ASIS, gust: ASIS }),
  // One that has been or is at hand the best match's newest run knows. Only a run at midnight UTC was tested.
  today: { high: { been: ASIS, ahead: HIGHS[0]! }, low: { been: ASIS, ahead: LOWS[0]! } },
  high: (mixed, _m, ahead, base) => {
    const back = ahead > HIGH_UP.days ? 0 : Math.min(1, Math.max(0, (elevation - HIGH_UP.from) / (HIGH_UP.to - HIGH_UP.from)));
    const high = (1 - back) * mixed + back * base;
    const hot = Math.min(1, Math.max(0, (base - HEAT.from) / (HEAT.whole - HEAT.from)));
    return high < base ? high + hot * (base - high) : high;
  },
  tempShare: baseShare,
  windShare: () => 1,
});

/** What the three models say: their temperatures (°C) by hour. */
export interface EuropeModels {
  time: number[];
  temps: Series[];
}

/** From Open-Meteo's answer to `europeUrl`; null without two models. */
export function parseEurope(raw: unknown): EuropeModels | null {
  const h: RawBlock | undefined = (raw as RawForecast | null)?.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const temps = EUROPE_MODELS.map((m) => {
    const v = h[`temperature_2m_${m}`];
    return Array.isArray(v) ? (v as Series) : [];
  });
  return temps.filter((s) => s.some(isNum)).length >= 2 ? { time: h.time, temps } : null;
}

/** The best match with the three models' temperatures mixed in (pure). Hours and days they don't have stay as they were. */
export function mixEurope(base: Forecast, models: EuropeModels, now = base.fetchedAt / 1000): Forecast {
  const h = base.hourly;
  const at = new Map(models.time.map((t, i) => [t, i]));
  const own = models.temps.map((s) => h.time.map((t) => s[at.get(t) ?? -1] ?? null));
  const temps = blended(own, h.time, now);
  // Everything else goes in as the best match has it, and gaps in it must not keep a day's high and low from being mixed.
  const filled: Forecast = { ...base, hourly: { ...h, wind10: h.wind10.map((v) => v ?? 0), gust10: h.gust10.map((v) => v ?? 0), precipProb: h.precipProb.map((v) => v ?? 0) } };
  const warmer = temps.map((v, i) => (isNum(v) && isNum(h.temp[i]) ? v - h.temp[i]! : 0));
  const blend: Blend = {
    hourly: { ...filled.hourly, temp: temps, feelsLike: h.feelsLike.map((v, i) => (isNum(v) ? v + warmer[i]! : v)) },
    daily: base.daily,
  };
  const m = mixBy(rules(base.elevation), filled, blend, now);
  if (m === filled) return base;
  const { temp: t, feelsLike, dewPoint, rh } = m.hourly;
  return {
    ...base,
    current: { ...base.current, temp: m.current.temp, feelsLike: m.current.feelsLike, rh: m.current.rh },
    hourly: { ...h, temp: t, feelsLike, dewPoint, rh },
    daily: { ...base.daily, tMax: m.daily.tMax, tMin: m.daily.tMin },
    mixed: "europe",
  };
}

/** [lon, lat] around the countries that were tested, and the small ones between them. Not Ukraine, Belarus or Russia. */
const AREA: readonly (readonly [number, number])[] = [
  [-10.2, 36], [-5.6, 35.97], [-2, 36.2], [5, 38.2], [8.6, 38.2], [11, 37.7], [11.7, 36.6], [14, 35.6], [22, 34.6], [27, 34.3], [31.5, 34.3], [34.9, 34.5], [34.9, 36], [36, 36], [37, 36.8],
  [37, 41.7], [31, 43.2], [29.8, 45], [28.2, 45.4], [30.1, 46.4], [29.2, 48], [26.6, 48.4], [24.9, 47.8], [22.9, 48], [22.2, 48.4], [22.6, 49.1], [24.1, 50.6], [23.6, 51.6], [23.8, 52.6], [23.9, 53.9],
  [25.7, 54.1], [26.8, 55.4], [28.2, 56.1], [27.5, 57.6], [28.1, 59.4], [27.8, 60.4], [31.5, 62.9], [30, 64], [29, 66.9], [30, 67.7], [28.5, 68.6], [31, 69.6], [31.5, 71.5],
  [10, 71.5], [-12, 67.3], [-25, 67], [-25, 63], [-12, 62.7], [-12, 43.5],
];
/** The UK and Ireland: the best match is the Met Office's there, whose licence would ask the mix to be shared alike. Takes in a strip of France near Calais. */
const BRITAIN = { south: 49.8, north: 61.5, east: 2 };

/** Whether the mix is for this place. Away from the Channel to some tens of kilometres: the models know no borders. */
export function inEurope(lat: number, lon: number): boolean {
  if (lat > BRITAIN.south && lat < BRITAIN.north && lon < BRITAIN.east) return false;
  let inside = false;
  for (let i = 0, j = AREA.length - 1; i < AREA.length; j = i++) {
    const [x1, y1] = AREA[i]!;
    const [x2, y2] = AREA[j]!;
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}
