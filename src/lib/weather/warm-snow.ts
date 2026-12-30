/**
 * The forecast's snow where it's too warm for it: San Francisco had "Snow" at 51 °F. Open-Meteo's best match makes the word
 * from the share of what falls that is frozen in the model, and any small share, high in the air or on a mountain in the
 * same square, may make "snow". Counted at 240 airports of the lower 48 (branch snow-too-warm-count, research/snow-too-warm):
 * of the hours in which something fell and it said snow, at 1 to 2 °C it was snow, also mixed with rain, in 66 and 57 of 100
 * (2022, 2026), at 2 to 3 °C in 25 and 24, and from 3 °C on in 5 and 4 (312 and 334 hours), and in 5 on days not looked at before (late 2021, 140 hours). So from there on it's rain, by the
 * colder end of the hour, and heavy wet snow below it stays. The National Blend's snow was right in 61 of 100 there: its
 * word stays, and the page has it in most hours (lib/us-mix).
 *
 * Other models and countries weren't counted: there it's rain only from 5 °C on. What a weather service or Google says stays
 * (Google's word: its centimeters are the best match's and may be gone),
 * and freezing rain, thunder and hail are never touched. Done once as a forecast is read (`withDayChances`), before the
 * Blend is mixed in, so that symbols, sentences, days, centimeters, widgets and notifications agree. StoredForecast.java has
 * the same for what Android asks itself; both run warm-snow.json.
 */
import type { Forecast } from "../api/forecast-shape";

/** °C, from which on a forecast's snow is rain: the best match's in the lower 48, and any other's. */
export const [RAIN_FROM, RAIN_FROM_ELSEWHERE] = [3, 5];
export const AS_RAIN: Record<number, number> = { 71: 61, 73: 63, 75: 65, 77: 51, 85: 80, 86: 82 };
/** Whose word isn't a model's, or was counted and holds: the Blend's, also as our own forecast has it from NOAA's files. */
const THEIRS = new Set<string | undefined>(["nws", "eccc", "google", "nbm", "own"]);

type Series = (number | null)[];
/** Whether a code is snow that can be too warm. */
export const isSnow = (code: number | null | undefined): code is number => code != null && code in AS_RAIN;
/** What a code comes to at so many °C: any but snow stays, and so does snow where nobody knows how warm it is. */
export const snowAt = <C extends number | null>(code: C, cold: number | null | undefined, from: number): C | number => (isSnow(code) && cold! >= from ? AS_RAIN[code]! : code);

type Some = Pick<Forecast, "source" | "codes" | "mixed" | "thawed"> & {
  hourly: Pick<Forecast["hourly"], "time" | "code"> & Partial<Pick<Forecast["hourly"], "temp" | "snowfall">>;
  daily: Pick<Forecast["daily"], "time" | "code"> & Partial<Pick<Forecast["daily"], "tMin">>;
  current?: Forecast["current"];
};

/** The forecast without snow where it's too warm. `here`: the best match in the lower 48. */
export function withoutWarmSnow<F extends Some>(f: F, here: boolean): F {
  if (f.mixed || THEIRS.has(f.source)) return f;
  const from = here ? RAIN_FROM : RAIN_FROM_ELSEWHERE;
  const { temp = [], snowfall, code, time } = f.hourly;
  /** The colder end of each hour, which ends at its time; NaN where nobody knows. */
  const cold = time.map((_, i) => Math.min(temp[i] ?? temp[i - 1] ?? NaN, temp[i - 1] ?? temp[i] ?? NaN));
  const cured = (list: Series) => list.map((v, i) => snowAt(v, cold[i], from));
  const hours = cured(code);
  const { current } = f;
  // It goes by the colder one of now and the hour we're in, as that hour does: "Rain now" stood over hours of snow while it cooled.
  // While something is said to fall, the word is an airport's or goes by it (./now-word).
  const inHour = current ? cold[time.findIndex((t) => t > current.time && t - 3600 <= current.time)]! : 0;
  const now = current && !current.falls ? snowAt(current.code, Math.min(current.temp ?? NaN, inHour > -99 ? inHour : 99), from) : current?.code;
  // A day keeps its snow where any of its hours has some.
  const days = f.daily.code.map((was, k) => {
    const start = f.daily.time[k]!;
    const own = time.flatMap((t, i) => (t > start && t <= (f.daily.time[k + 1] ?? start + 86_400) ? [i] : []));
    if (!own.length || own.some((i) => code[i] == null)) return snowAt(was, f.daily.tMin?.[k], from);
    return isSnow(was) && own.some((i) => hours[i] !== code[i]) && !own.some((i) => isSnow(hours[i])) ? AS_RAIN[was]! : was;
  });
  return {
    ...f,
    thawed: { hours: [...(f.thawed?.hours ?? []), ...time.filter((_, i) => hours[i] !== code[i])], now: f.thawed?.now || now !== current?.code },
    ...(f.codes && { codes: cured(f.codes) }),
    ...(current && { current: { ...current, code: now } }),
    hourly: { ...f.hourly, code: hours, ...(snowfall && { snowfall: snowfall.map((v, i) => (v && cold[i]! >= from ? 0 : v)) }) },
    daily: { ...f.daily, code: days },
  };
}
