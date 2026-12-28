/**
 * Environment Canada's city forecast in the shape every page reads. No requests in here; asking for it is
 * lib/canada-forecast.
 *
 * It says what the weather is, 24 hours ahead, and then a high for each day and a low for each night. What it doesn't
 * say stays unknown: amounts of rain, humidity and clouds by the hour, UV, and any hour past the 24.
 */
import type { Forecast } from "./api/forecast-shape";
import { sunPosition } from "./astro/sun";
import { sunCrossings } from "./astro/sun-day";
import { midnights, offsetIn } from "./nws-grid";
import { CLEAR, CLOUDY, MOSTLY_CLEAR, MOSTLY_CLOUDY, PARTLY_CLOUDY, type SkyCode } from "./weather/sky";

const HOUR = 3600;
const HORIZON = -0.833;
/** An entry not brought up to date for this long counts as none: some are weeks old. */
export const CITY_OLD_MS = 12 * 3_600_000;
/** The weather a station saw this long ago isn't the weather now. */
const SEEN_MS = 2 * 3_600_000;
/** Fewer hours ahead than this aren't a forecast to stand in with. */
const HOURS_NEEDED = 6;

/** Everything in it comes twice. */
interface Both<T> {
  en?: T;
}
interface Measure {
  value?: Both<number | string>;
}
interface Icon {
  value?: number | null;
}
interface CityHour {
  timestamp?: string;
  iconCode?: Icon;
  condition?: Both<string>;
  /** The chance of rain or snow, in percent. */
  lop?: Measure;
  temperature?: Measure;
  windChill?: Measure;
  humidex?: Measure;
  uv?: { index?: Measure };
  wind?: { speed?: Measure; gust?: Measure; direction?: Measure };
}
interface CityPeriod {
  /** "Thursday", "Thursday night": without a date. */
  period?: { value?: Both<string> };
  abbreviatedForecast?: { icon?: Icon; textSummary?: Both<string> };
  cloudPrecip?: Both<string>;
  temperatures?: { temperature?: { class?: Both<string>; value?: Both<number | string> }[] };
}
export interface CityPage {
  properties?: {
    lastUpdated?: string;
    name?: { en?: string; fr?: string };
    url?: { en?: string; fr?: string };
    currentConditions?: {
      timestamp?: Both<string>;
      iconCode?: Icon;
      condition?: Both<string>;
      station?: { value?: Both<string>; lat?: Both<string>; lon?: Both<string> };
      temperature?: Measure;
      dewpoint?: Measure;
      relativeHumidity?: Measure;
      pressure?: Measure;
      windChill?: Measure;
      humidex?: Measure;
      wind?: { speed?: Measure; gust?: Measure; bearing?: Measure };
    };
    forecastGroup?: { timestamp?: Both<string>; forecasts?: CityPeriod[] };
    hourlyForecastGroup?: { hourlyForecasts?: CityHour[] };
  };
}

const numberOf = (m: Measure | undefined): number | null => {
  const v = m?.value?.en;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
/** km/h → m/s. "calm" is no wind. */
const windOf = (m: Measure | undefined): number | null => (m?.value?.en === "calm" ? 0 : ((v) => (v == null ? null : v / 3.6))(numberOf(m)));

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const bearingOf = (m: Measure | undefined): number | null => {
  const i = POINTS.indexOf(String(m?.value?.en ?? ""));
  return i < 0 ? null : i * 22.5;
};

/**
 * Environment Canada's pictures of a dry sky, by day and by night. Its pages give no amount, only these and their words.
 * 4, 5, 34 and 35 are a sky that clouds over or clears up.
 */
export const CANADA_SKY: Readonly<Record<number, SkyCode>> = {
  0: CLEAR, 30: CLEAR,
  1: MOSTLY_CLEAR, 31: MOSTLY_CLEAR,
  2: PARTLY_CLOUDY, 32: PARTLY_CLOUDY, 4: PARTLY_CLOUDY, 34: PARTLY_CLOUDY, 5: PARTLY_CLOUDY, 35: PARTLY_CLOUDY, 22: PARTLY_CLOUDY,
  3: MOSTLY_CLOUDY, 33: MOSTLY_CLOUDY,
  10: CLOUDY,
};

/**
 * Its pictures as WMO codes, for ours. From 30 on they're a night's. Where a picture stands for a mixture, the words
 * decide: "Freezing rain" and "Ice pellets" mustn't look like rain.
 */
export function codeOf(icon: number | null | undefined, words = ""): number | null {
  const w = words.toLowerCase().replace(/risk of .*$/, "");
  if (/^freezing drizzle|(?<!risk of )freezing drizzle$/.test(w)) return 56;
  if (/freezing rain/.test(w) && !/chance|possib/.test(w)) return 66;
  if (w === "drifting snow") return 36;
  switch (icon) {
    case 24: case 23: case 44: return 45;
    case 28: return 53;
    case 6: case 36: return 80;
    case 11: return 61;
    case 12: return 63;
    case 13: return 65;
    case 14: return 66;
    case 7: case 37: case 15: return 68;
    case 8: case 38: return 85;
    case 16: return 71;
    case 17: case 25: case 40: return 73;
    case 18: return 75;
    case 26: case 27: return 77;
    case 9: case 19: case 39: case 46: case 47: return 95;
    default: return CANADA_SKY[icon ?? -1] ?? null;
  }
}

/** The same for the weather now, where only the next hour's forecast tells of it: what there is a risk of isn't there. */
function codeNow(hour: CityHour): number | null {
  const words = hour.condition?.en ?? "";
  const code = codeOf(hour.iconCode?.value, words);
  if (code !== 95 || !/risk of/i.test(words)) return code;
  const sure = words.toLowerCase().split(/[.,]? *risk of/)[0]!;
  return /chance/.test(sure) ? 2 : /shower/.test(sure) ? 80 : /snow|flurr/.test(sure) ? 71 : /rain/.test(sure) ? 63 : 2;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export interface CityPlace {
  lat: number;
  lon: number;
  timezone: string;
  /** From the place asked for. */
  km: number;
}

/** Null when it's too old or has nothing to go by. `lat` and `lon` of the answer are the place's own, not the city's. */
export function parseCity(page: CityPage, place: CityPlace, fetchedAt: number): Forecast | null {
  const p = page.properties;
  const { lat, lon, timezone, km } = place;
  if (!p || !(fetchedAt - Date.parse(p.lastUpdated ?? "") < CITY_OLD_MS)) return null;
  const now = Math.floor(fetchedAt / 1000);
  const hours = (p.hourlyForecastGroup?.hourlyForecasts ?? []).flatMap((h) => {
    const t = Date.parse(h.timestamp ?? "") / 1000;
    return Number.isFinite(t) && numberOf(h.temperature) != null ? [{ t, h }] : [];
  });
  if (hours.filter((x) => x.t > now).length < HOURS_NEEDED) return null;

  // The days its periods are for. The first one's name says which day the count begins on: one written after midnight can
  // still begin with the night before.
  const written = Date.parse(p.forecastGroup?.timestamp?.en ?? "") / 1000;
  const periods = p.forecastGroup?.forecasts ?? [];
  const nameOf = (x: CityPeriod | undefined) => /^(\w+day)( night)?$/.exec(x?.period?.value?.en?.trim().toLowerCase() ?? "");
  const starts = midnights(timezone, now, 10);
  const dayOf = (t: number) => Math.floor((t + offsetIn(timezone, t)) / 86_400);
  const today = dayOf(now);
  const wanted = DAYS.indexOf(nameOf(periods[0])?.[1] ?? "");
  // The first day of 1970 was a Thursday.
  let day = [0, -1, 1].map((d) => dayOf(written) + d).find((d) => (((d + 4) % 7) + 7) % 7 === wanted);
  const byDay = new Map<number, { high?: number; low?: number; code?: number | null; chance?: number | null; night?: CityPeriod }>();
  const on = (d: number) => byDay.get(d) ?? (byDay.set(d, {}), byDay.get(d)!);
  if (Number.isFinite(written) && fetchedAt / 1000 - written < 24 * HOUR)
    for (const [i, x] of periods.entries()) {
      const name = nameOf(x);
      if (day == null || !name) break;
      const weekday = DAYS.indexOf(name[1]!);
      if (i && weekday !== (((day + 4) % 7) + 7) % 7) day++;
      // A gap or an order nobody expects: what came before still stands.
      if (weekday !== (((day + 4) % 7) + 7) % 7) break;
      const value = x.temperatures?.temperature?.[0]?.value?.en;
      const temp = typeof value === "number" ? value : null;
      if (name[2]) {
        // A night's low is the morning's it ends on.
        if (temp != null) on(day + 1).low = temp;
        continue;
      }
      if (temp != null) on(day).high = temp;
      on(day).code = codeOf(x.abbreviatedForecast?.icon?.value, x.abbreviatedForecast?.textSummary?.en);
      const chance = /(\d+) percent chance/i.exec(x.cloudPrecip?.en ?? "")?.[1];
      on(day).chance = chance ? Number(chance) : null;
    }

  const first = starts[0]!;
  const last = hours.at(-1)!.t;
  const time = Array.from({ length: Math.floor((last - first) / HOUR) + 1 }, (_, i) => first + i * HOUR);
  const none = () => new Array<number | null>(time.length).fill(null);
  const each = (of: (h: CityHour) => number | null, later = 0) => {
    const out = none();
    for (const { t, h } of hours) {
      const i = Math.round((t - first) / HOUR) + later;
      if (i >= 0 && i < out.length) out[i] = of(h);
    }
    return out;
  };
  const hourly: Forecast["hourly"] = {
    time,
    temp: each((h) => numberOf(h.temperature)),
    rh: none(),
    dewPoint: none(),
    feelsLike: each((h) => numberOf(h.windChill) ?? numberOf(h.humidex)),
    // Our hours hold the chance and the weather of the hour that ends then: ice at 80% isn't to stand beside the dry hour's 0%.
    precipProb: each((h) => numberOf(h.lop), 1),
    precip: none(),
    snowfall: none(),
    code: each((h) => codeOf(h.iconCode?.value, h.condition?.en), 1),
    pressureMsl: none(),
    surfacePressure: none(),
    cloud: none(),
    cloudLow: none(),
    cloudMid: none(),
    cloudHigh: none(),
    visibility: none(),
    wind10: each((h) => windOf(h.wind?.speed)),
    wind80: none(),
    wind120: none(),
    wind180: none(),
    dir10: each((h) => bearingOf(h.wind?.direction)),
    dir80: none(),
    dir120: none(),
    dir180: none(),
    gust10: each((h) => windOf(h.wind?.gust)),
    uv: none(),
    isDay: time.map((t) => (sunPosition(new Date(t * 1000), lat, lon).altitude > HORIZON ? 1 : 0)),
    cape: none(),
  };

  // As many days as have a high, one after the other.
  const count = Math.max(1, Array.from({ length: 9 }, (_, k) => k).filter((k) => k === 0 || byDay.get(today + k)?.high != null).findIndex((k, i, all) => all[i + 1] !== k + 1) + 1);
  const days = starts.slice(0, count);
  const daily = Object.fromEntries(
    ["code", "tMax", "tMin", "sunrise", "sunset", "uvMax", "precipSum", "precipProbMax", "windMax", "gustMax", "windDir", "daylight"].map((k) => [k, days.map((): number | null => null)]),
  ) as unknown as Forecast["daily"];
  daily.time = days;
  const seen = p.currentConditions;
  const fresh = fetchedAt - Date.parse(seen?.timestamp?.en ?? "") < SEEN_MS;
  const hour = hours.find((x) => x.t + HOUR > now)!.h;
  const temp = (fresh ? numberOf(seen?.temperature) : null) ?? numberOf(hour.temperature);
  days.forEach((start, d) => {
    const next = starts[d + 1]!;
    const said = byDay.get(today + d);
    const inDay = time.flatMap((t, i) => (t >= start && t < next ? [i] : []));
    const values = (s: readonly (number | null)[], more: (number | null | undefined)[] = []) => [...inDay.map((i) => s[i]), ...more].filter((v): v is number => v != null);
    // Today's go by what is left of it as well.
    const temps = values(hourly.temp, d === 0 ? [temp] : []);
    daily.tMax[d] = said?.high != null || d === 0 ? Math.max(...values([], [said?.high]), ...temps) : null;
    // A night can be warmer than the day after it: the day itself is the low then.
    daily.tMin[d] = said?.low != null || d === 0 ? Math.min(...values([], [said?.low, daily.tMax[d]]), ...temps) : null;
    const ended = time.flatMap((t, i) => (t > start && t <= next ? [i] : []));
    const codes = ended.map((i) => hourly.code[i]).filter((v) => v != null);
    daily.code[d] = said?.code ?? (codes.length ? Math.max(...codes) : null);
    const over = ended.map((i) => hourly.precipProb[i]).filter((v) => v != null);
    daily.precipProbMax[d] = d === 0 && over.length ? Math.max(...over) : (said?.chance ?? null);
    const sun = sunCrossings(new Date(start * 1000), (next - start) / HOUR, lat, lon, HORIZON);
    const rise = sun.find((c) => c.rising)?.time.getTime();
    const set = sun.find((c) => !c.rising)?.time.getTime();
    daily.sunrise[d] = rise == null ? null : Math.round(rise / 1000);
    daily.sunset[d] = set == null ? null : Math.round(set / 1000);
    // Without either it stays down or up all day: how it stands in the middle of it tells.
    daily.daylight[d] = rise != null && set != null && set > rise ? Math.round((set - rise) / 1000) : rise == null && set == null ? (sunPosition(new Date((start + next) * 500), lat, lon).altitude > HORIZON ? 86_400 : 0) : null;
    if (d === 0) {
      const most = (s: readonly (number | null)[]) => (values(s).length ? Math.max(...values(s)) : null);
      daily.windMax[0] = most(hourly.wind10);
      daily.gustMax[0] = most(hourly.gust10);
    }
  });

  // The hour now is in: its forecast begins with the next one, so it has what the station sees.
  const at = Math.floor((now - first) / HOUR);
  const put = (key: keyof Omit<Forecast["hourly"], "time">, v: number | null) => {
    hourly[key][at] ??= v;
  };
  const wind = fresh ? seen?.wind : undefined;
  const pressure = fresh ? numberOf(seen?.pressure) : null;
  const current: Forecast["current"] = {
    time: now,
    temp,
    rh: fresh ? numberOf(seen?.relativeHumidity) : null,
    feelsLike: (fresh && numberOf(seen?.temperature) != null ? (numberOf(seen?.windChill) ?? numberOf(seen?.humidex)) : (numberOf(hour.windChill) ?? numberOf(hour.humidex))) ?? null,
    isDay: sunPosition(new Date(fetchedAt), lat, lon).altitude > HORIZON ? 1 : 0,
    precip: null,
    code: (fresh ? codeOf(seen?.iconCode?.value, seen?.condition?.en) : null) ?? codeNow(hour),
    cloud: null,
    // Kilopascals.
    pressureMsl: pressure == null ? null : pressure * 10,
    surfacePressure: null,
    windSpeed: windOf(wind?.speed) ?? windOf(hour.wind?.speed),
    windDir: wind ? numberOf(wind.bearing) : bearingOf(hour.wind?.direction),
    windGust: wind ? windOf(wind.gust) : windOf(hour.wind?.gust),
  };
  put("temp", temp);
  // Its weather stands at its end.
  if (at + 1 < time.length) hourly.code[at + 1] ??= current.code;
  put("rh", current.rh);
  put("dewPoint", fresh ? numberOf(seen?.dewpoint) : null);
  put("feelsLike", current.feelsLike);
  put("pressureMsl", current.pressureMsl);
  put("wind10", current.windSpeed);
  put("dir10", current.windDir);
  put("gust10", current.windGust);
  return {
    lat,
    lon,
    elevation: 0,
    timezone,
    utcOffsetSeconds: offsetIn(timezone, now),
    fetchedAt,
    current,
    hourly,
    daily,
    minutely15: null,
    source: "eccc",
    city: { name: p.name?.en ?? "", nameFr: p.name?.fr, km, url: p.url?.en ?? "https://weather.gc.ca/" },
  };
}
