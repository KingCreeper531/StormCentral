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
const AS_RAIN: Record<number, number> = { 71: 61, 73: 63, 75: 65, 77: 51, 85: 80, 86: 82 };
/** Whose word isn't a model's, or was counted and holds: the Blend's, also as our own forecast has it from NOAA's files. */
const THEIRS = new Set<string | undefined>(["nws", "eccc", "google", "nbm", "own"]);

type Series = (number | null)[];
/** Whether a code is snow that can be too warm. */
export const isSnow = (code: number | null | undefined): code is number => code != null && code in AS_RAIN;
/** The snow that such a rain was. */
export const asSnow = (rain: number | null): number | null => Number(Object.keys(AS_RAIN).find((k) => AS_RAIN[+k] === rain) ?? NaN) || rain;
/** What a code comes to at so many °C: any but snow stays, and so does snow where nobody knows how warm it is. */
export const snowAt = <C extends number | null>(code: C, cold: number | null | undefined, from: number): C | number => (code != null && cold != null && cold >= from ? (AS_RAIN[code] ?? code) : code);

type Some = Pick<Forecast, "source" | "codes" | "mixed" | "thawed"> & {
  hourly: Pick<Forecast["hourly"], "time" | "code"> & Partial<Pick<Forecast["hourly"], "temp" | "snowfall">>;
  daily: Pick<Forecast["daily"], "time" | "code"> & Partial<Pick<Forecast["daily"], "tMin">>;
  current?: Forecast["current"];
};

/** The forecast without snow where it's too warm; the very same one where there's none, as nearly always. `here`: the best match in the lower 48. */
export function withoutWarmSnow<F extends Some>(f: F, here: boolean): F {
  if (f.mixed || THEIRS.has(f.source)) return f;
  const from = here ? RAIN_FROM : RAIN_FROM_ELSEWHERE;
  const { temp = [], snowfall, code, time } = f.hourly;
  /** The colder end of each hour, which ends at its time. */
  const cold = temp.map((v, i) => (v == null ? (temp[i - 1] ?? null) : Math.min(v, temp[i - 1] ?? v)));
  const cured = <S extends Series | undefined>(list: S, by: (v: number | null, c: number | null | undefined) => number | null): S => {
    const out = list?.map((v, i) => by(v, cold[i]));
    return out?.some((v, i) => v !== list![i]) ? (out as S) : list;
  };
  const word = (v: number | null, c: number | null | undefined) => snowAt(v, c, from);
  const [hours, codes] = [cured(code, word), cured(f.codes, word)];
  const cm = cured(snowfall, (v, c) => (v && c != null && c >= from ? 0 : v));
  const { current } = f;
  // While something is said to fall, the word is an airport's or goes by it (./now-word).
  // It goes by the colder one of now and the hour we're in, as that hour does: "Rain now" stood over hours of snow while it cooled.
  const at = current ? time.findIndex((t) => t > current.time && t - 3600 <= current.time) : -1;
  const now = current && !current.falls ? snowAt(current.code, Math.min(current.temp ?? cold[at] ?? -99, cold[at] ?? 99), from) : current?.code;
  // A day keeps its snow where any of its hours has some.
  const days = f.daily.code.map((was, k) => {
    if (was == null || !AS_RAIN[was]) return was;
    const [start, end] = [f.daily.time[k]!, f.daily.time[k + 1] ?? f.daily.time[k]! + 86_400];
    const own = time.flatMap((t, i) => (t > start && t <= end ? [i] : []));
    if (!own.length || own.some((i) => code[i] == null)) return snowAt(was, f.daily.tMin?.[k], from);
    return own.some((i) => hours[i] !== code[i]) && !own.some((i) => AS_RAIN[hours[i]!]) ? AS_RAIN[was]! : was;
  });
  if (hours === code && codes === f.codes && cm === snowfall && now === current?.code && days.every((c, k) => c === f.daily.code[k])) return f;
  const thawed = [...time.filter((_, i) => hours[i] !== code[i]), ...(current && now !== current.code ? [current.time] : [])];
  return { ...f, thawed: [...(f.thawed ?? []), ...thawed], ...(codes && { codes }), ...(current && { current: { ...current, code: now ?? null } }), hourly: { ...f.hourly, code: hours, ...(cm && { snowfall: cm }) }, daily: { ...f.daily, code: days } };
}
