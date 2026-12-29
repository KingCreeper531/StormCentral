/**
 * The forecast's snow where it's too warm for it: San Francisco had "Snow" at 51 °F. The code comes from the share of what
 * falls that is frozen in the model, also high above the ground or on a mountain in the same square, and any small share
 * may make "snow". So an hour's snow is only believed where it's cold enough, with its centimeters; between the two limits
 * it's rain and snow. TODO-COUNT
 *
 * For Open-Meteo's forecasts, wherever they are from. What a weather service, an airport or Google says of itself stays, and
 * freezing rain, thunder and hail are never touched. Done once as a forecast is read (`withDayChances`), so that symbols,
 * sentences, days, widgets and notifications agree. Pure; StoredForecast.java has the same for what Android asks itself,
 * and both run warm-snow.json.
 */
import type { Forecast } from "../api/forecast-shape";

/** °C, by the colder end of the hour: under the first it's snow, from the second on rain. */
export const [SNOW_UNDER, RAIN_FROM] = [4, 5];
const AS_RAIN: Record<number, number> = { 71: 61, 73: 63, 75: 65, 77: 51, 85: 80, 86: 82 };
const BOTH = 68;
/** A forecaster's own word, not a model's. */
const THEIRS = new Set<string | undefined>(["nws", "eccc", "google"]);

/** What a snow code comes to at so many °C; any other stays, and so does snow where nobody knows how warm it is. */
export function snowAt(code: number, cold: number | null | undefined): number {
  const rain = AS_RAIN[code];
  return !rain || cold == null || !Number.isFinite(cold) || cold < SNOW_UNDER ? code : cold < RAIN_FROM ? BOTH : rain;
}

type Series = (number | null)[];
/** The colder end of each hour, which ends at its time. */
const colder = (temp: Series): Series => temp.map((v, i) => (v == null ? (temp[i - 1] ?? null) : Math.min(v, temp[i - 1] ?? v)));
/** Codes by the hours' temperatures. The same list where nothing changes. */
export function codesAt<C extends Series>(code: C, temp: Series): C {
  const cold = colder(temp);
  const out = code.map((c, i) => (c == null ? c : snowAt(c, cold[i])));
  return out.some((c, i) => c !== code[i]) ? (out as C) : code;
}
/** Centimeters of snow by them: none where it's rain. */
export function depthsAt<C extends Series>(cm: C, temp: Series): C {
  const cold = colder(temp);
  return cm.some((v, i) => v && (cold[i] ?? 0) >= RAIN_FROM) ? (cm.map((v, i) => (v && (cold[i] ?? 0) >= RAIN_FROM ? 0 : v)) as C) : cm;
}

type Some = Pick<Forecast, "source" | "codes" | "warmSnow"> & {
  hourly: Pick<Forecast["hourly"], "time" | "code"> & Partial<Pick<Forecast["hourly"], "temp" | "snowfall">>;
  daily: Pick<Forecast["daily"], "time" | "code"> & Partial<Pick<Forecast["daily"], "tMin">>;
  current?: Forecast["current"];
};

/** The forecast without snow where it's too warm. The very same one where there's none, as nearly always. */
export function withoutWarmSnow<F extends Some>(f: F): F {
  const { temp, snowfall, code, time } = f.hourly;
  if (THEIRS.has(f.source)) return f;
  const hours = temp ? codesAt(code, temp) : code;
  const codes = temp && f.codes ? codesAt(f.codes, temp) : f.codes;
  const cm = temp && snowfall ? depthsAt(snowfall, temp) : snowfall;
  const { current } = f;
  // While something is said to fall, the word is an airport's or goes by it (./now-word).
  const now = current?.code != null && !current.falls ? snowAt(current.code, current.temp) : current?.code;
  // A day keeps its snow where any of its hours has some.
  const days = f.daily.code.map((was, k) => {
    if (was == null || snowAt(was, Infinity) === was) return was;
    const [from, to] = [f.daily.time[k]!, f.daily.time[k + 1] ?? f.daily.time[k]! + 86_400];
    const own = time.flatMap((t, i) => (t > from && t <= to ? [[code[i], hours[i]] as const] : []));
    if (!own.length || own.some(([c]) => c == null)) return snowAt(was, f.daily.tMin?.[k]);
    if (!own.some(([c, h]) => c !== h) || own.some(([, h]) => h != null && AS_RAIN[h])) return was;
    return own.some(([, h]) => h === BOTH) ? BOTH : AS_RAIN[was]!;
  });
  if (hours === code && codes === f.codes && cm === snowfall && now === current?.code && days.every((c, k) => c === f.daily.code[k])) return f;
  const changed = (was: Series | undefined, is: Series | undefined) => Object.fromEntries((was ?? []).flatMap((c, i) => (c !== is![i] ? [[i, c]] : [])));
  const { hours: h, cm: s, days: d } = f.warmSnow ?? {};
  return {
    ...f,
    warmSnow: { hours: { ...changed(code, hours), ...changed(f.codes, codes), ...h }, cm: { ...changed(snowfall, cm), ...s }, days: { ...changed(f.daily.code, days), ...d }, now: f.warmSnow?.now ?? (now !== current?.code ? current?.code : undefined) },
    ...(codes && { codes }),
    ...(current && { current: { ...current, code: now ?? null } }),
    hourly: { ...f.hourly, code: hours, ...(cm && { snowfall: cm }) },
    daily: { ...f.daily, code: days },
  };
}

/** What was changed, by its place in the lists. */
export interface WarmSnow {
  hours: Record<number, number | null>;
  cm: Record<number, number | null>;
  days: Record<number, number | null>;
  now?: number | null;
}

/** The forecast with the snow it came with, for one whose temperatures are still to change (lib/us-mix). What has the sky's word since keeps that. */
export function withItsSnow(f: Forecast): Forecast {
  const was = f.warmSnow;
  if (!was) return f;
  const { warmSnow: _, ...rest } = f;
  const back = (list: Series, by: Record<number, number | null>, least: number) => list.map((v, i) => (i in by && (v ?? 0) >= least ? by[i]! : v));
  return {
    ...rest,
    ...(f.codes && { codes: back(f.codes, was.hours, 0) }),
    current: { ...f.current, code: was.now !== undefined && (f.current.code ?? 0) >= 51 ? was.now : f.current.code },
    hourly: { ...f.hourly, code: back(f.hourly.code, was.hours, 51), snowfall: back(f.hourly.snowfall, was.cm, 0) },
    daily: { ...f.daily, code: back(f.daily.code, was.days, 51) },
  };
}
