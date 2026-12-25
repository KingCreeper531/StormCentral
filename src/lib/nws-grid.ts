/**
 * The National Weather Service's grid forecast in the shape every page reads. No requests and no packages in here, so
 * GitHub's jobs (record/) can use it too; asking for it is lib/nws-forecast.
 *
 * It has no UV, CAPE, pressure or winds aloft: those stay unknown.
 * Also runs in the Android background runner, so nothing here may need Intl.
 */
import type { Forecast } from "./api/forecast-shape";
import { trueNow } from "./feeds/true-time";
import { sunPosition } from "./astro/sun";
import { sunCrossings } from "./astro/sun-day";

const HOUR = 3600;
const DAY = 86_400;
/** The sun's upper edge at the horizon, refraction included. */
const HORIZON = -0.833;

interface Layer<V = number | null> {
  uom?: string;
  values?: { validTime: string; value: V }[];
}

interface WeatherItem {
  coverage?: string | null;
  weather?: string | null;
  intensity?: string | null;
}

interface GridProperties {
  updateTime?: string;
  elevation?: { value?: number | null };
  weather?: Layer<WeatherItem[]>;
  [layer: string]: unknown;
}

/** "2026-12-23T12:00:00+00:00/P1DT6H" → epoch seconds of its start and end. */
export function parseSpan(validTime: string): { start: number; end: number } | null {
  const [from, length] = validTime.split("/");
  const start = Date.parse(from ?? "") / 1000;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(length ?? "");
  if (!Number.isFinite(start) || !m) return null;
  const seconds = Number(m[1] ?? 0) * DAY + Number(m[2] ?? 0) * HOUR + Number(m[3] ?? 0) * 60;
  return seconds > 0 ? { start, end: start + seconds } : null;
}

const spans = <V>(layer: Layer<V> | undefined) => (layer?.values ?? []).flatMap((v) => (parseSpan(v.validTime) ? [{ ...parseSpan(v.validTime)!, value: v.value }] : []));

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Seconds to add to UTC for the clock in `zone` at `t`. Without Intl (the background runner), the device's. */
export function offsetIn(zone: string, t: number): number {
  const at = new Date(t * 1000);
  if (typeof Intl !== "undefined") {
    try {
      const p = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
          .formatToParts(at)
          .map((x) => [x.type, Number(x.value)]),
      );
      return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) / 1000 - Math.floor(t / 60) * 60;
    } catch {
      /* unknown zone name: the device's */
    }
  }
  return -at.getTimezoneOffset() * 60;
}

/** Local midnights from the day of `now` on, `count` of them. */
export function midnights(zone: string, now: number, count: number): number[] {
  const today = Math.floor((now + offsetIn(zone, now)) / DAY);
  return Array.from({ length: count }, (_, k) => {
    const wall = (today + k) * DAY;
    const guess = wall - offsetIn(zone, wall - offsetIn(zone, now));
    return guess;
  });
}

const cloudCode = (sky: number | null) => (sky == null ? null : sky < 20 ? 0 : sky < 50 ? 1 : sky < 80 ? 2 : 3);

/** Words for "it may": the sky is shown instead, and the chance says the rest. */
const MAYBE = new Set(["slight_chance", "chance", "isolated", "scattered", "patchy"]);

/** The forecaster's weather for an hour as a WMO code, for our icons; null when it's just the sky. */
export function wmoOf(items: readonly WeatherItem[] | null | undefined): number | null {
  let worst: number | null = null;
  for (const { coverage, weather, intensity } of items ?? []) {
    if (!weather || (coverage && MAYBE.has(coverage))) continue;
    const step = intensity === "heavy" ? 2 : intensity === "light" || intensity === "very_light" ? 0 : 1;
    const code =
      weather === "thunderstorms"
        ? 95
        : weather === "snow" || weather === "blizzard"
          ? [71, 73, 75][step]!
          : weather === "snow_showers"
            ? step === 2
              ? 86
              : 85
            : weather === "freezing_rain" || weather === "sleet"
              ? step === 2
                ? 67
                : 66
              : weather === "freezing_drizzle"
                ? step === 2
                  ? 57
                  : 56
                : weather === "rain"
                  ? [61, 63, 65][step]!
                  : weather === "rain_showers"
                    ? [80, 81, 82][step]!
                    : weather === "drizzle"
                      ? [51, 53, 55][step]!
                      : weather === "freezing_fog"
                        ? 48
                        : weather === "fog"
                          ? 45
                          : null;
    if (code != null && (worst == null || code > worst)) worst = code;
  }
  return worst;
}

/** The grid forecast for one place in the app's shape (pure). */
export function parseNwsGrid(input: unknown, place: { lat: number; lon: number; timezone: string }, fetchedAt = trueNow()): Forecast {
  const g = ((input as { properties?: GridProperties })?.properties ?? {}) as GridProperties;
  const { lat, lon, timezone } = place;
  const now = Math.floor(fetchedAt / 1000);
  const layer = (name: string) => spans(g[name] as Layer | undefined);
  const temps = layer("temperature");
  const lastTemp = temps.reduce((end, s) => (s.value != null ? Math.max(end, s.end) : end), 0);

  // Whole days, as far as the temperatures reach: a last day with only its first hours would show a wrong high.
  const starts = midnights(timezone, now, 10);
  const days = starts.slice(0, 9).filter((_, i) => i === 0 || lastTemp >= starts[i + 1]! - 6 * HOUR);
  const first = starts[0]!;
  const end = Math.max(first + HOUR, Math.min(starts[days.length]!, Math.max(lastTemp, first + HOUR)));
  const time = Array.from({ length: Math.ceil((end - first) / HOUR) }, (_, i) => first + i * HOUR);

  /** The value that holds at each hour. */
  const at = (name: string, scale = 1): (number | null)[] => {
    const out = new Array<number | null>(time.length).fill(null);
    for (const s of layer(name)) {
      const v = num(s.value);
      if (v == null) continue;
      for (let i = Math.max(0, Math.ceil((s.start - first) / HOUR)); i < time.length && time[i]! < s.end; i++) out[i] = v * scale;
    }
    return out;
  };
  /** Each hour's value is for the hour that ends then, as in Open-Meteo's answers; `share` spreads a total over its hours. */
  const ending = (name: string, share: boolean, scale = 1): (number | null)[] => {
    const out = new Array<number | null>(time.length).fill(null);
    for (const s of layer(name)) {
      const v = num(s.value);
      if (v == null) continue;
      const each = (share ? v / ((s.end - s.start) / HOUR) : v) * scale;
      for (let i = Math.max(0, Math.floor((s.start - first) / HOUR) + 1); i < time.length && time[i]! <= s.end; i++) out[i] = each;
    }
    return out;
  };

  const none = () => new Array<number | null>(time.length).fill(null);
  const cloud = at("skyCover");
  const precip = ending("quantitativePrecipitation", true);
  const sky: (number | null)[] = cloud.map(cloudCode);
  for (const s of spans(g.weather)) {
    const c = wmoOf(s.value);
    if (c == null) continue;
    for (let i = Math.max(0, Math.ceil((s.start - first) / HOUR)); i < time.length && time[i]! < s.end; i++) sky[i] = c;
  }
  /** Like the chances: at the end of the hour it is for. */
  const code = time.map((_, i) => sky[Math.max(0, i - 1)]!);

  const hourly: Forecast["hourly"] = {
    time,
    temp: at("temperature"),
    rh: at("relativeHumidity"),
    dewPoint: at("dewpoint"),
    feelsLike: at("apparentTemperature"),
    precipProb: ending("probabilityOfPrecipitation", false),
    precip,
    snowfall: ending("snowfallAmount", true, 0.1),
    code,
    pressureMsl: none(),
    surfacePressure: none(),
    cloud,
    cloudLow: none(),
    cloudMid: none(),
    cloudHigh: none(),
    visibility: at("visibility"),
    wind10: at("windSpeed", 1 / 3.6),
    wind80: none(),
    wind120: none(),
    wind180: none(),
    dir10: at("windDirection"),
    dir80: none(),
    dir120: none(),
    dir180: none(),
    gust10: ending("windGust", false, 1 / 3.6),
    uv: none(),
    isDay: time.map((t) => (sunPosition(new Date(t * 1000), lat, lon).altitude > HORIZON ? 1 : 0)),
    cape: none(),
  };

  const nil = () => days.map((): number | null => null);
  const daily: Forecast["daily"] = {
    time: days,
    code: nil(),
    tMax: nil(),
    tMin: nil(),
    sunrise: nil(),
    sunset: nil(),
    uvMax: nil(),
    precipSum: nil(),
    precipProbMax: nil(),
    windMax: nil(),
    gustMax: nil(),
    windDir: nil(),
    daylight: nil(),
  };
  days.forEach((start, d) => {
    const next = starts[d + 1]!;
    const inDay = time.flatMap((t, i) => (t >= start && t < next ? [i] : []));
    const values = (s: readonly (number | null)[]) => inDay.map((i) => s[i]).filter((v): v is number => v != null);
    const most = (s: readonly (number | null)[]) => (values(s).length ? Math.max(...values(s)) : null);
    // A high is its afternoon's, and a low the morning's it ends on. The day's own hours may go past both: an evening
    // that gets colder than the morning was, a warm front at midnight.
    const high = layer("maxTemperature").find((s) => (s.start + s.end) / 2 >= start && (s.start + s.end) / 2 < next && s.value != null);
    const low = layer("minTemperature").find((s) => s.end > start && s.end <= next && s.value != null);
    const day = values(hourly.temp);
    const highs = [num(high?.value), ...day].filter((v): v is number => v != null);
    const lows = [num(low?.value), ...day].filter((v): v is number => v != null);
    daily.tMax[d] = highs.length ? Math.max(...highs) : null;
    daily.tMin[d] = lows.length ? Math.min(...lows) : null;
    daily.code[d] = most(sky);
    // Totals and chances are for the hour that ends: midnight's belong to the day before.
    const over = time.flatMap((t, i) => (t > start && t <= next ? [i] : []));
    const rain = over.map((i) => precip[i]).filter((v): v is number => v != null);
    const chance = over.map((i) => hourly.precipProb[i]).filter((v): v is number => v != null);
    daily.precipSum[d] = rain.length ? rain.reduce((a, b) => a + b, 0) : null;
    daily.precipProbMax[d] = chance.length ? Math.max(...chance) : null;
    daily.windMax[d] = most(hourly.wind10);
    daily.gustMax[d] = most(hourly.gust10);
    let x = 0;
    let y = 0;
    for (const i of inDay) {
      const v = hourly.wind10[i];
      const dir = hourly.dir10[i];
      if (v == null || dir == null) continue;
      x += v * Math.sin((dir * Math.PI) / 180);
      y += v * Math.cos((dir * Math.PI) / 180);
    }
    daily.windDir[d] = x || y ? Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) : null;
    const sun = sunCrossings(new Date(start * 1000), (next - start) / HOUR, lat, lon, HORIZON);
    const rise = sun.find((c) => c.rising)?.time.getTime();
    const set = sun.find((c) => !c.rising)?.time.getTime();
    daily.sunrise[d] = rise == null ? null : Math.round(rise / 1000);
    daily.sunset[d] = set == null ? null : Math.round(set / 1000);
    // Without either it stays down or up all day: how it stands in the middle of it tells.
    daily.daylight[d] = rise != null && set != null && set > rise ? Math.round((set - rise) / 1000) : rise == null && set == null ? (sunPosition(new Date((start + next) * 500), lat, lon).altitude > HORIZON ? 86_400 : 0) : null;
  });

  // Now: between this hour's value and the next one's.
  const i = Math.max(0, Math.min(time.length - 1, Math.floor((now - first) / HOUR)));
  const between = (s: readonly (number | null)[]) => {
    const a = s[i] ?? null;
    const b = s[i + 1] ?? null;
    return a != null && b != null ? a + ((b - a) * (now - time[i]!)) / HOUR : a;
  };
  // In a day's last hour, now is already on its way to tomorrow's first.
  const temp = between(hourly.temp);
  if (temp != null) {
    daily.tMax[0] = Math.max(daily.tMax[0] ?? temp, temp);
    daily.tMin[0] = Math.min(daily.tMin[0] ?? temp, temp);
  }
  return {
    lat,
    lon,
    elevation: num(g.elevation?.value) ?? 0,
    timezone,
    utcOffsetSeconds: offsetIn(timezone, now),
    fetchedAt,
    current: {
      time: now,
      temp,
      rh: between(hourly.rh),
      feelsLike: between(hourly.feelsLike),
      isDay: sunPosition(new Date(fetchedAt), lat, lon).altitude > HORIZON ? 1 : 0,
      precip: hourly.precip[i + 1] ?? null,
      code: sky[i] ?? null,
      cloud: hourly.cloud[i] ?? null,
      pressureMsl: null,
      surfacePressure: null,
      windSpeed: between(hourly.wind10),
      windDir: hourly.dir10[i] ?? null,
      windGust: hourly.gust10[i + 1] ?? hourly.gust10[i] ?? null,
    },
    hourly,
    daily,
    minutely15: null,
    source: "nws",
  };
}
