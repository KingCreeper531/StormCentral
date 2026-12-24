/**
 * The best-match forecast improved for the contiguous US: NOAA's National Blend of Models (NBM, through Open-Meteo)
 * mixed with what the best match gives there (HRRR for two days, then GFS), and the days' highs, lows, wind and
 * chance of rain corrected for the errors both have in common.
 *
 * The numbers below were fitted on 82 days from December 2024 to December 2026 at 168 airports, and then checked on
 * 41 other days of that time: every one of these values came closer than the best match alone, for every day tested.
 * Days 8 to 10 use the seventh day's and weren't tested, nor was the temperature "now" (an hour ahead was).
 */
import type { Forecast } from "./api/open-meteo";

type Series = (number | null)[];

/** The National Blend's part, on the same hours as the forecast it goes over. */
export type Blend = Pick<Forecast, "hourly" | "daily">;

/** By days ahead: today and tomorrow, 2, 3, 4 and 5, 6 on. Offsets in °C and m/s. */
interface Step {
  high: { nbm: number; base: number; add: number };
  low: { nbm: number; add: number };
  wind: { nbm: number; base: number; add: number };
  gust: { nbm: number; base: number; add: number };
  /** Logistic: the largest chance, the chance that any hour is wet, a constant. */
  rain: { most: number; any: number; add: number };
}

const F = 5 / 9;
const MPH = 0.44704;
/** a·(°F) + b as fitted, in °C: the scale's own 32° has to come along. */
const temp = (nbm: number, base: number, addF: number) => ({ nbm, base, add: ((nbm + base - 1) * 32 + addF) * F });
const speed = (nbm: number, base: number, addMph: number) => ({ nbm, base, add: addMph * MPH });
const step = (h: [number, number, number], l: [number, number], w: [number, number, number], g: [number, number, number], r: [number, number, number]): Step => ({
  high: temp(...h),
  low: temp(l[0], 0, l[1]),
  wind: speed(...w),
  gust: speed(...g),
  rain: { most: r[0], any: r[1], add: r[2] },
});

const STEPS: readonly Step[] = [
  step([0.776, 0.223, 1.706], [1.02, -2.567], [0.657, 0.37, 2.647], [0.802, 0.462, -2.506], [0.606, 0.588, -0.087]),
  step([0.844, 0.156, 1.715], [1.021, -2.694], [0.708, 0.299, 3.153], [1.013, 0.28, -2.141], [0.438, 0.55, -0.265]),
  step([0.871, 0.125, 2.103], [1.02, -2.729], [0.748, 0.246, 3.681], [1.071, 0.224, -1.267], [0.124, 0.75, -0.526]),
  step([0.863, 0.129, 2.365], [1.03, -3.441], [0.778, 0.228, 3.68], [1.104, 0.22, -1.399], [0.134, 0.735, -0.524]),
  step([0.918, 0.072, 2.677], [1.033, -3.721], [0.82, 0.149, 4.368], [1.149, 0.167, -0.319], [0.143, 0.712, -0.5]),
];
const stepFor = (daysAhead: number) => STEPS[daysAhead <= 1 ? 0 : daysAhead <= 3 ? daysAhead - 1 : daysAhead <= 5 ? 3 : 4]!;

const HOUR = 3600;
const logit = (p: number) => Math.log(Math.min(0.99, Math.max(0.01, p)) / (1 - Math.min(0.99, Math.max(0.01, p))));

/**
 * The chance of rain on a day (0..100) from its hours' chances. The National Blend gives a chance for each hour at
 * first, and one for every six hours (repeated in each of them) from about a day and a half on: those count once.
 */
export function dayChance(times: readonly number[], chances: Series, now: number, s: Step["rain"] = STEPS[0]!.rain): number | null {
  let most = 0;
  let dry = 1;
  let seen = 0;
  for (let i = 0; i < times.length; i++) {
    const p = chances[i];
    if (p == null) continue;
    seen++;
    most = Math.max(most, p / 100);
    const sameBlock = i > 0 && times[i]! > now + 30 * HOUR && chances[i - 1] === p && (times[i]! / HOUR - 1) % 6 !== 0;
    if (!sameBlock) dry *= 1 - p / 100;
  }
  if (!seen) return null;
  return Math.round(100 / (1 + Math.exp(-(s.most * logit(most) + s.any * logit(1 - dry) + s.add))));
}

/** The best match with the National Blend mixed in (pure). Where the Blend has nothing, the best match stays. */
export function mixUs(base: Forecast, nbm: Blend, now = base.fetchedAt / 1000): Forecast {
  const at = new Map(nbm.hourly.time.map((t, i) => [t, i]));
  const h = base.hourly;
  const idx = h.time.map((t) => at.get(t));
  const has = idx.map((k) => k != null && nbm.hourly.temp[k] != null);
  if (!has.some(Boolean)) return base;

  const take = (key: "temp" | "rh" | "dewPoint" | "feelsLike" | "precipProb" | "precip" | "snowfall" | "code"): Series =>
    h.time.map((_, i) => (has[i] ? (nbm.hourly[key][idx[i]!] ?? h[key][i] ?? null) : (h[key][i] ?? null)));
  const share = (key: "wind10" | "gust10"): Series =>
    h.time.map((t, i) => {
      const a = has[i] ? nbm.hourly[key][idx[i]!] : null;
      const b = h[key][i] ?? null;
      if (a == null || b == null) return a ?? b;
      const w = t <= now + 48 * HOUR ? 0.7 : 0.85;
      return w * a + (1 - w) * b;
    });
  const hourly: Forecast["hourly"] = {
    ...h,
    temp: take("temp"),
    rh: take("rh"),
    dewPoint: take("dewPoint"),
    feelsLike: take("feelsLike"),
    precipProb: take("precipProb"),
    precip: take("precip"),
    snowfall: take("snowfall"),
    code: take("code"),
    wind10: share("wind10"),
    gust10: share("gust10"),
  };

  const d = base.daily;
  const daily: Forecast["daily"] = { ...d, code: [...d.code], tMax: [...d.tMax], tMin: [...d.tMin], precipSum: [...d.precipSum], precipProbMax: [...d.precipProbMax], windMax: [...d.windMax], gustMax: [...d.gustMax] };
  const today = d.time.reduce((k, t, i) => (t <= now ? i : k), 0);
  d.time.forEach((start, k) => {
    const end = d.time[k + 1] ?? start + 24 * HOUR;
    const inDay = h.time.flatMap((t, i) => (t >= start && t < end ? [i] : []));
    // A day the Blend covers in part would get the wrong high or low.
    if (k < today || !inDay.length || !inDay.every((i) => has[i])) return;
    const s = stepFor(k - today);
    const over = (series: Series, best: (...v: number[]) => number) => {
      const v = inDay.map((i) => series[i]).filter((x): x is number => x != null);
      return v.length ? best(...v) : null;
    };
    const blend = (key: "temp" | "wind10" | "gust10"): Series => h.time.map((_, i) => (has[i] ? (nbm.hourly[key][idx[i]!] ?? null) : null));
    const mix = (a: number | null, b: number | null, m: { nbm: number; base: number; add: number }) => (a != null && b != null ? m.nbm * a + m.base * b + m.add : null);
    const nbmLow = over(blend("temp"), Math.min);
    const high = mix(over(blend("temp"), Math.max), over(h.temp, Math.max), s.high);
    const low = nbmLow == null ? null : s.low.nbm * nbmLow + s.low.add;
    if (high != null && low != null) {
      daily.tMax[k] = Math.max(high, low);
      daily.tMin[k] = Math.min(high, low);
    }
    const wind = mix(over(blend("wind10"), Math.max), over(h.wind10, Math.max), s.wind);
    const gust = mix(over(blend("gust10"), Math.max), over(h.gust10, Math.max), s.gust);
    if (wind != null) daily.windMax[k] = Math.max(0, wind);
    if (gust != null) daily.gustMax[k] = Math.max(gust, daily.windMax[k] ?? 0);
    // Rain is for the hour that ends: the day's hours are those after its midnight up to the next one.
    const rainy = h.time.flatMap((t, i) => (t > start && t <= end ? [i] : []));
    const chance = dayChance(rainy.map((i) => h.time[i]!), rainy.map((i) => hourly.precipProb[i] ?? null), now, s.rain);
    if (chance != null) daily.precipProbMax[k] = chance;
    const rain = rainy.map((i) => hourly.precip[i]).filter((v): v is number => v != null);
    if (rain.length) daily.precipSum[k] = rain.reduce((a, b) => a + b, 0);
    const code = nbm.daily.code[nbm.daily.time.indexOf(start)];
    if (code != null) daily.code[k] = code;
  });

  // The figure at the top goes with the first hours of the chart under it.
  const i = h.time.findIndex((t) => t <= base.current.time && base.current.time < t + HOUR);
  const between = (series: Series) => {
    const a = i < 0 ? null : (series[i] ?? null);
    const b = series[i + 1] ?? null;
    return a != null && b != null ? a + ((b - a) * (base.current.time - h.time[i]!)) / HOUR : a;
  };
  const current = has[i]
    ? { ...base.current, temp: between(hourly.temp) ?? base.current.temp, feelsLike: between(hourly.feelsLike) ?? base.current.feelsLike, rh: between(hourly.rh) ?? base.current.rh }
    : base.current;
  return { ...base, current, hourly, daily };
}
