/**
 * The best match for the contiguous US: NOAA's National Blend of Models mixed with what Open-Meteo's best match gives
 * there (HRRR for up to two days, then GFS), and each day's high, low and strongest wind corrected for the errors both
 * share. Open-Meteo's documentation names the RRFS in place of the HRRR, but on December 29, 2026, it still answered with
 * the HRRR. With the RRFS the mix would be as near: 0.06 °F at most in a high, on 30 days from September to December 2026.
 *
 * The weights of the days ahead (`STEPS`) were fitted on 82 days from December 2024 to December 2026 at 168 airports and
 * checked on 41 others: highs, lows and hourly temperatures came closer than the best match alone on every day tested, up
 * to a week ahead. Days 8 and 9 use the seventh's and weren't tested. The hours' weights were chosen on the same 82 days.
 *
 * Everything here has to agree: a day's low and high are the lowest and highest of its hours, and icons go with the
 * chance of rain. Runs in the Android background runner too.
 */
import type { Forecast } from "./api/forecast-shape";
import { isIce, isStorm, withDayChances } from "./day-chance";
import { skyCode } from "./weather/sky";
import { AS_RAIN, isSnow, RAIN_FROM } from "./weather/warm-snow";

type Series = (number | null)[];

/**
 * The National Blend's part. `ground`: how high (m) its grid square lies, when its temperatures are the square's own.
 * Without it they have been moved to the place's height already, lows as much as highs.
 */
export type Blend = Pick<Forecast, "hourly" | "daily"> & { ground?: number | null };

/**
 * Which way of mixing this is. One more with each change to what it says, and a line in lib/forecast-record `CHANGES`:
 * the record of how close the forecast was says from when on it counts the new one.
 */
export const MIX_FORMULA = 2;

export interface Mix {
  nbm: number;
  base: number;
  add: number;
}
export interface HighMix extends Mix {
  /** The part of `add` that fades in the cold. */
  warmer: number;
}
interface Step {
  high: HighMix;
  low: Mix;
  wind: Mix;
  gust: Mix;
}

const HOUR = 3600;
const F = 5 / 9;
const MPH = 0.44704;
/** Less than this apart, two hours are equally warm or windy: nobody forecasts a thousandth of a degree. */
const EQUAL = 0.001;
/** a·°F + b, as fitted, in °C: the scale's own 32° comes along. */
const temp = (nbm: number, base: number, addF: number): Mix => ({ nbm, base, add: ((nbm + base - 1) * 32 + addF) * F });
const highOf = (nbm: number, base: number, addF: number): HighMix => ({ ...temp(nbm, base, addF), warmer: addF * F });
const speed = (nbm: number, base: number, addMph: number): Mix => ({ nbm, base, add: addMph * MPH });

/** By days ahead: today and 1, 2, 3, 4 and 5, 6 on. Fitted in °F and mph. */
const STEPS: readonly Step[] = [
  { high: highOf(0.776, 0.223, 1.706), low: temp(1.02, 0, -2.567), wind: speed(0.657, 0.37, 2.647), gust: speed(0.802, 0.462, -2.506) },
  { high: highOf(0.844, 0.156, 1.715), low: temp(1.021, 0, -2.694), wind: speed(0.708, 0.299, 3.153), gust: speed(1.013, 0.28, -2.141) },
  { high: highOf(0.871, 0.125, 2.103), low: temp(1.02, 0, -2.729), wind: speed(0.748, 0.246, 3.681), gust: speed(1.071, 0.224, -1.267) },
  { high: highOf(0.863, 0.129, 2.365), low: temp(1.03, 0, -3.441), wind: speed(0.778, 0.228, 3.68), gust: speed(1.104, 0.22, -1.399) },
  { high: highOf(0.918, 0.072, 2.677), low: temp(1.033, 0, -3.721), wind: speed(0.82, 0.149, 4.368), gust: speed(1.149, 0.167, -0.319) },
];
export const stepFor = (ahead: number) => STEPS[ahead <= 1 ? 0 : ahead <= 3 ? ahead - 1 : ahead <= 5 ? 3 : 4]!;

/**
 * Today's high and low go by how far off they are. One that has already been, or is at hand, the best match knows about
 * as well: its newest run has seen the hours before. From four hours ahead the Blend leads. Fitted on 41 of those days
 * at 6 AM, noon and 6 PM Central, and checked on 42 days nothing else had used.
 */
export const TODAY = {
  high: { been: highOf(0.416, 0.587, 1.136), ahead: highOf(0.755, 0.249, 1.161) },
  low: { been: temp(0.576, 0.45, -2.25), ahead: temp(0.895, 0.106, -1.808) },
};

/**
 * A gust from here on (40 mph) that the best match has for today is never shown weaker: its newest run sees storms the
 * Blend misses. On 83 days that caught 43 instead of 32 of 240 gusts of 58 mph and more, with 80 false alarms instead
 * of 50, and the average miss stayed the same. Below it, taking the larger one made the average worse. For the days
 * ahead the mix was nearer in strong gusts too.
 */
const STRONG_GUST = 40 * MPH;

/**
 * What is added to a high up to two days ahead fades out in the cold, from whole at 38 °F to nothing at 0 °F: there
 * both sources run less too cool. Chosen on the 82 days (1,352 highs under 32 °F, on 33 of them). Further ahead the
 * cold needs it too.
 */
export const COLD_DAYS = 2;
export const inCold = (c: number) => Math.min(1, Math.max(0, (c * 1.8 + 32) / 38));

/** How much the best match counts in an hour's temperature: half now, as its newest run knows the weather best, and nothing after a day. */
export function baseShare(hoursAhead: number): number {
  if (hoursAhead <= 0) return 0.5;
  if (hoursAhead <= 3) return 0.5 - (0.2 * hoursAhead) / 3;
  if (hoursAhead <= 6) return 0.3 - (0.1 * (hoursAhead - 3)) / 3;
  return hoursAhead < 24 ? (0.2 * (24 - hoursAhead)) / 18 : 0;
}
/** …and in its wind, which HRRR and GFS help with all the way. */
const baseWindShare = (hoursAhead: number) => (hoursAhead <= 48 ? 0.3 : 0.15);

/** …and in the snow, tomorrow and the day after: a little nearer than the Blend alone (lib/snow). */
const BASE_SNOW = 0.3;

/** °C for each metre a place lies above or below the square of a forecast's grid, as Open-Meteo moves temperatures. */
export const LAPSE = 0.0065;
/** A night's lowest and a day's highest hour are the ones within this many hours. */
const AROUND = 12;

/**
 * The Blend's hours moved to the place's height: its highs in full, its lows not at all, and the hours between by how
 * far up they are from the low to the high within half a day. At night cold air lies in the valleys: on 91 days and at
 * 2,171 airports and mountain stations that had no part in choosing it, a low left alone was nearer, by 1.4 °F for tomorrow
 * where the place is 200 m or more above the grid and by 0.9 where it is that far below.
 */
export function toHeight(raw: Series, shift: number): Series {
  if (!shift) return raw;
  return raw.map((v, i) => {
    if (!isNum(v)) return v;
    const near = raw.slice(Math.max(0, i - AROUND), i + AROUND + 1).filter(isNum);
    const [low, high] = [Math.min(...near), Math.max(...near)];
    return v + shift * (high - low > 0.1 ? (v - low) / (high - low) : 0.5);
  });
}

/**
 * What a valley's low is colder than any forecast has it on a dry, calm night (°F): at most this for today, tomorrow and
 * the day after, and from the third day on. It goes with how deep the place lies (lib/valley, 0 to 1), falls to nothing
 * as the chance of rain in six hours goes to 40%, and as the mean wind of the night goes from 3 to 9 mph. Chosen on 62
 * days; on the 91 others the lows it takes 1° or more off came 0.14 °F nearer, and their lean of 1.1° went away.
 */
const VALLEY = { near: 1.75, far: 1.5, farFrom: 3, wet: 40, still: 3, windy: 9 };

/** The largest chance (%) of rain in six hours that end from a day's midnight to 2 PM; `at`: hours by their time. */
function nightChance(time: readonly number[], chance: Series, midnight: number): number | null {
  let most: number | null = null;
  const six = 6 * HOUR;
  for (let end = (Math.floor(midnight / six) + 1) * six; end <= midnight + 14 * HOUR; end += six) {
    const block = time.flatMap((t, i) => (t > end - six && t <= end && isNum(chance[i]) ? [chance[i]!] : []));
    if (!block.length) continue;
    const top = Math.max(...block);
    // The nearer hours have chances of their own: that of all six lies between the largest and what they add up to.
    const any = 100 * (1 - block.reduce((dry, p) => dry * (1 - p / 100), 1));
    most = Math.max(most ?? 0, block.every((p) => p === top) ? top : Math.sqrt(top * any));
  }
  return most;
}

/** How much (°C) comes off the low of the day that begins at `midnight`. */
export function valleyCold(deep: number, ahead: number, midnight: number, time: readonly number[], chance: Series, wind: Series): number {
  if (!(deep > 0)) return 0;
  const wet = nightChance(time, chance, midnight);
  const night = time.flatMap((t, i) => (t >= midnight && t <= midnight + 9 * HOUR && isNum(wind[i]) ? [wind[i]!] : []));
  if (wet == null || !night.length) return 0;
  const mph = night.reduce((a, b) => a + b, 0) / night.length / MPH;
  const left = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (to - v) / (to - from)));
  return (ahead < VALLEY.farFrom ? VALLEY.near : VALLEY.far) * F * deep * left(wet, 0, VALLEY.wet) * left(mph, VALLEY.still, VALLEY.windy);
}

/** Hours on either side of a day's top or bottom that are bent towards it. */
export const BEND = 3;

/** Under this chance (%) nothing falls in an icon, and from `SURE` on something does. */
const SLIGHT = 20;
const SURE = 60;
const isWet = (code: number | null) => code != null && code >= 51;
const skyOf = (cloud: number | null) => (cloud == null ? 2 : skyCode(cloud));
/** Rain or snow for an icon, from an hour's amounts (mm, cm) and temperature. */
function wetCode(mm: number | null, cm: number | null, tempC: number | null): number {
  if ((cm ?? 0) > 0 || (tempC != null && tempC <= 0)) return (cm ?? 0) >= 1.5 ? 75 : (cm ?? 0) >= 0.5 ? 73 : 71;
  return (mm ?? 0) >= 4 ? 65 : (mm ?? 0) >= 1 ? 63 : 61;
}

/** The least rain (mm) in 15 minutes that counts as rain (lib/weather/rain-outlook, `WET_MM`). */
const WET_QUARTER = 0.1;

const isNum = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The snow that such a rain was. */
const asSnow = (rain: number | null): number | null => Number(Object.keys(AS_RAIN).find((k) => AS_RAIN[+k] === rain) ?? NaN) || rain;

/** Runs come every hour; past this age (hours) something is wrong with them, and the best match is newer. */
const OLDEST_RUN_H = 12;
/** `began`: when the Blend's run began (epoch ms), null when nobody could say. */
export const runTooOld = (began: number | null, now: number) => began != null && now - began > OLDEST_RUN_H * HOUR * 1000;

/** Relative humidity (%) from the temperature and the dew point (°C). */
export const humidity = (t: number, dew: number) => {
  const vapour = (x: number) => Math.exp((17.625 * x) / (243.04 + x));
  return Math.min(100, Math.round((100 * vapour(dew)) / vapour(t)));
};

/** Whether the Blend has every hour of the next day: a late or broken one isn't used at all. */
function covers(nbm: Blend, now: number): boolean {
  let n = 0;
  nbm.hourly.time.forEach((t, i) => {
    if (t > now - HOUR && t <= now + 24 * HOUR && isNum(nbm.hourly.temp[i]) && isNum(nbm.hourly.wind10[i]) && isNum(nbm.hourly.precipProb[i])) n++;
  });
  return n >= 24;
}

/**
 * The hours in which the best match has rain in every 15 minutes. The page shows those 15 minutes, which the Blend
 * doesn't have, so there its amount and code stay too: rain in one and none in the other would deny each other. Measured
 * on HRRR's hours with as much rain (0.4 mm or more, 2,381 of them, up to six hours after its run): 58 in 100 were wet
 * where the Blend's chance was 20 to 59%, 88 where it was higher, but only 22 where it was lower. There the hour stays dry.
 */
function rainyByQuarters(base: Forecast, chance: Series): boolean[] {
  const quarters = new Map(base.minutely15?.time.map((t, i) => [t, base.minutely15!.precip[i]]));
  return base.hourly.time.map((t, i) => (chance[i] ?? 0) >= SLIGHT && isNum(base.hourly.precip[i]) && [2700, 1800, 900, 0].every((s) => (quarters.get(t - s) ?? 0) >= WET_QUARTER));
}

/**
 * The best match with the National Blend mixed in (pure). Hours and days the Blend doesn't have stay as they were.
 * `deep`: how deep the place lies below the land around it (lib/valley `valleyDepth`).
 */
export function mixUs(base: Forecast, nbm: Blend, now = base.fetchedAt / 1000, deep = 0): Forecast {
  if (!covers(nbm, now)) return base;
  // What was moved to the place's height stays as it is: the valleys' cold was measured on the squares' own lows.
  if (!isNum(nbm.ground)) deep = 0;
  const h = base.hourly;
  const time = h.time;
  const at = new Map(nbm.hourly.time.map((t, i) => [t, i]));
  type Key = Exclude<keyof Forecast["hourly"], "time">;
  /** The Blend's series on the forecast's own hours. */
  const blend = (key: Key): Series => time.map((t) => nbm.hourly[key][at.get(t) ?? -1] ?? null);
  const raw = blend("temp");
  const shift = isNum(nbm.ground) && isNum(base.elevation) ? LAPSE * (nbm.ground - base.elevation) : 0;
  const nTemp = toHeight(raw, shift);
  /** What the height does to an hour's temperature it does to what it feels like and to the dew point. */
  const along = (own: Series): Series => (shift ? own.map((v, i) => (isNum(v) && isNum(raw[i]) ? v + nTemp[i]! - raw[i]! : v)) : own);
  const has = nTemp.map(isNum);
  const mixed = (key: Key, share: (hoursAhead: number) => number, own = blend(key)): Series =>
    time.map((t, i) => {
      const a = has[i] ? own[i] : null;
      const b = h[key][i] ?? null;
      if (!isNum(a) || !isNum(b)) return isNum(a) ? a : b;
      const w = share((t - now) / HOUR);
      return (1 - w) * a + w * b;
    });
  const taken = (key: Key): Series => blend(key).map((v, i) => (has[i] ? v : null) ?? h[key][i] ?? null);

  const precipProb = taken("precipProb");
  const rainy = rainyByQuarters(base, precipProb);
  const nWind = blend("wind10");
  const nGust = blend("gust10");
  const hourly: Forecast["hourly"] = {
    ...h,
    temp: mixed("temp", baseShare, nTemp),
    rh: mixed("rh", baseShare),
    dewPoint: mixed("dewPoint", baseShare, along(blend("dewPoint"))),
    feelsLike: mixed("feelsLike", baseShare, along(blend("feelsLike"))),
    precipProb,
    precip: taken("precip").map((v, i) => (rainy[i] ? h.precip[i]! : v)),
    snowfall: mixed("snowfall", () => BASE_SNOW),
    code: taken("code"),
    wind10: mixed("wind10", baseWindShare, nWind),
    gust10: mixed("gust10", baseWindShare, nGust),
  };

  const d = base.daily;
  const daily: Forecast["daily"] = { ...d, code: [...d.code], tMax: [...d.tMax], tMin: [...d.tMin], precipSum: [...d.precipSum], windMax: [...d.windMax], gustMax: [...d.gustMax] };
  const today = d.time.reduce((k, t, i) => (t <= now ? i : k), 0);
  /** The days that are mixed, with their hours. A day the Blend has only in part would get a wrong high or low. */
  const days = d.time.flatMap((start, k) => {
    const end = d.time[k + 1] ?? start + 24 * HOUR;
    const hours = time.flatMap((t, i) => (t >= start && t < end ? [i] : []));
    const all = hours.length >= 23 && hours.every((i) => has[i] && [h.temp[i], h.wind10[i], h.gust10[i], nWind[i], nGust[i]].every(isNum));
    return k >= today && all ? [{ k, start, end, hours }] : [];
  });

  const extreme = (s: Series, hours: readonly number[], best: (...v: number[]) => number) => best(...hours.map((i) => s[i]!));
  const apply = (m: Mix, a: number, b: number) => m.nbm * a + m.base * b + m.add;
  /** What the hours around the days' tops and bottoms are moved by. */
  const bend = { temp: time.map(() => 0), wind10: time.map(() => 0), gust10: time.map(() => 0) };
  /** The hours at hand keep what was found best for them: the bend starts at nothing now and is whole `BEND` hours on. */
  const whole = (i: number) => (time[i]! <= now - HOUR ? 1 : Math.min(1, Math.max(0, time[i]! - now) / (BEND * HOUR)));
  const pull = (key: keyof typeof bend, i: number, by: number) => {
    for (let j = Math.max(0, i - BEND + 1); j < Math.min(time.length, i + BEND); j++) if (has[j]) bend[key][j]! += by * (1 - Math.abs(j - i) / BEND) * whole(j);
  };
  const plan = days.map(({ k, hours }) => {
    const s = stepFor(k - today);
    // Of equal hours the first: how much each source counts goes with the second, and its rounding took now one, now another.
    const where = (series: Series, best: (...v: number[]) => number) => {
      const figure = extreme(series, hours, best);
      return hours.find((i) => Math.abs(series[i]! - figure) < EQUAL)!;
    };
    const top = where(hourly.temp, Math.max);
    const bottom = where(hourly.temp, Math.min);
    const windy = where(hourly.wind10, Math.max);
    const gusty = where(hourly.gust10, Math.max);
    /** The day's figure from both sources' own, never inside what its hours have. */
    const figure = (which: "high" | "low", i: number, best: (...v: number[]) => number) => {
      const [a, b] = [extreme(raw, hours, best) + (which === "high" ? shift : 0), extreme(h.temp, hours, best)];
      const cold = which === "low" ? valleyCold(deep, k - today, d.time[k]!, time, taken("precipProb"), nWind) : 0;
      const of = (m: Mix | HighMix) => {
        const whole = apply(m, a, b);
        return "warmer" in m && k - today <= COLD_DAYS ? whole - m.warmer * (1 - inCold(whole - m.warmer)) : whole - cold;
      };
      if (k > today) return best(of(s[which]), hourly.temp[i]!);
      const ahead = Math.min(1, Math.max(0, (time[i]! - now) / (4 * HOUR)));
      // A low that has already been is known: the valley's cold is in it.
      return best((1 - ahead) * (of(TODAY[which].been) + cold) + ahead * of(TODAY[which].ahead), hourly.temp[i]!);
    };
    const high = figure("high", top, Math.max);
    const low = figure("low", bottom, Math.min);
    const wind = Math.max(0, apply(s.wind, extreme(nWind, hours, Math.max), extreme(h.wind10, hours, Math.max)), hourly.wind10[windy]!);
    const ownGust = extreme(h.gust10, hours, Math.max);
    const strong = k === today && ownGust >= STRONG_GUST ? ownGust : 0;
    const gust = Math.max(wind, apply(s.gust, extreme(nGust, hours, Math.max), ownGust), hourly.gust10[gusty]!, strong);
    pull("temp", top, high - hourly.temp[top]!);
    pull("temp", bottom, low - hourly.temp[bottom]!);
    pull("wind10", windy, wind - hourly.wind10[windy]!);
    pull("gust10", gusty, gust - hourly.gust10[gusty]!);
    return { k, hours, high, low, wind, gust, top, bottom, windy, gusty };
  });
  const moved = (s: Series, by: readonly number[]): Series => s.map((v, i) => (isNum(v) ? v + by[i]! : v));
  hourly.temp = moved(hourly.temp, bend.temp);
  hourly.feelsLike = moved(hourly.feelsLike, bend.temp);
  hourly.wind10 = moved(hourly.wind10, bend.wind10);
  hourly.gust10 = moved(hourly.gust10, bend.gust10);
  for (const { k, hours, high, low, wind, gust, top, bottom, windy, gusty } of plan) {
    // The day's own hour gets its figure, unless it's at hand: there the hours keep what was found best for them.
    const exact = (i: number, at: number) => i === at && whole(i) === 1;
    for (const i of hours) {
      const was = hourly.temp[i]!;
      hourly.temp[i] = exact(i, top) ? high : exact(i, bottom) ? low : Math.min(high, Math.max(low, was));
      if (isNum(hourly.feelsLike[i])) hourly.feelsLike[i] = hourly.feelsLike[i]! + hourly.temp[i]! - was;
      hourly.wind10[i] = exact(i, windy) ? wind : Math.min(wind, Math.max(0, hourly.wind10[i]!));
      hourly.gust10[i] = exact(i, gusty) ? gust : Math.min(gust, Math.max(hourly.wind10[i]!, hourly.gust10[i]!));
    }
    daily.tMax[k] = high;
    daily.tMin[k] = low;
    daily.windMax[k] = wind;
    daily.gustMax[k] = gust;
  }
  hourly.dewPoint = hourly.dewPoint.map((v, i) => (isNum(v) && isNum(hourly.temp[i]) ? Math.min(v, hourly.temp[i]!) : v));
  hourly.rh = hourly.rh.map((v, i) => (has[i] && isNum(hourly.temp[i]) && isNum(hourly.dewPoint[i]) ? humidity(hourly.temp[i]!, hourly.dewPoint[i]!) : v));
  // The wind higher up is the best match's alone: never less than what blows at the ground.
  for (const key of ["wind80", "wind120", "wind180"] as const) hourly[key] = h[key].map((v, i) => (has[i] && isNum(v) && isNum(hourly.wind10[i]) ? Math.max(v, hourly.wind10[i]!) : v));

  // The Blend's codes have no freezing rain, so the best match's stays: ice is what people have to know about.
  // Icons go with the chance: nothing falls at 10%, and at 70% it isn't just the sky. Thunder keeps its own (`isStorm`).
  // Snow of the best match that was too warm stays snow where the Blend has snow as well, and colder: the more dangerous word doesn't give way.
  // By their times: the hours may have been cut since.
  const were = new Map(base.unthawed?.time.map((t, i) => [t, base.unthawed!.hours[i]]));
  const thawed = (i: number) => isSnow(were.get(time[i]!)) && !isSnow(h.code[i]);
  const colder = (i: number) => [nTemp[i - 1], nTemp[i]].filter(isNum).reduce((a, b) => Math.min(a, b), Infinity);
  const both = (i: number, code: number | null) => thawed(i) && isSnow(code) && (!has[i] || colder(i) < RAIN_FROM);
  const own = hourly.code.map((code, i) => {
    const chance = has[i] ? hourly.precipProb[i] : null;
    if (!isNum(chance)) return code;
    if (isIce(h.code[i] ?? 0) && chance >= SLIGHT) return h.code[i]!;
    if (rainy[i] && isWet(h.code[i] ?? null) && !isStorm(code)) return both(i, code) ? code : h.code[i]!;
    if (!isWet(code) && chance >= SURE) return wetCode(hourly.precip[i] ?? null, hourly.snowfall[i] ?? null, hourly.temp[i] ?? null);
    return code;
  });
  hourly.code = own.map((code, i) => (has[i] && isNum(code) && isWet(code) && !isStorm(code) && (hourly.precipProb[i] ?? SLIGHT) < SLIGHT ? skyOf(h.cloud[i] ?? null) : code));

  // And no centimeters beside its rain.
  hourly.snowfall = hourly.snowfall.map((v, i) => (v && thawed(i) && isWet(own[i] ?? null) && !isSnow(own[i]) ? 0 : v));

  // Now goes with the hours on either side of it.
  const i = time.findIndex((t) => t <= base.current.time && base.current.time < t + HOUR);
  const between = (s: Series, was: number | null) => {
    const a = s[i] ?? null;
    const b = s[i + 1] ?? null;
    return isNum(a) && isNum(b) ? a + ((b - a) * (base.current.time - time[i]!)) / HOUR : was;
  };
  const c = base.current;
  const known = i >= 0 && has[i];
  // The hour we're in, also where the reading is from the one before.
  const ends = Math.max(i, time.findIndex((t) => t > now) - 1) + 1;
  const current: Forecast["current"] = known
    ? {
        ...c,
        temp: between(hourly.temp, c.temp),
        feelsLike: between(hourly.feelsLike, c.feelsLike),
        rh: Math.round(between(hourly.rh, c.rh) ?? 0) || c.rh,
        // What falls now is the newest run's to say, but its snow that was too warm stays where the hour we're in has the Blend's.
        code: isSnow(base.unthawed?.now) && !isSnow(c.code) && isSnow(hourly.code[ends]) ? asSnow(c.code) : (c.precip ?? 0) > 0 || isWet(c.code) ? c.code : isWet(hourly.code[i]!) ? c.code : (hourly.code[i] ?? c.code),
      }
    : c;
  const cover = (key: "tMax" | "tMin" | "windMax" | "gustMax", v: number | null, best: (...v: number[]) => number) => {
    const day = daily[key][today];
    if (isNum(v) && isNum(day)) daily[key][today] = best(day, v);
  };
  cover("tMax", current.temp, Math.max);
  cover("tMin", current.temp, Math.min);
  cover("windMax", current.windSpeed, Math.max);
  cover("gustMax", current.windGust, Math.max);

  // The days' names are the Blend's, then up to the hours: what falls most in them, ice and thunder before anything.
  for (const { k, start } of days) daily.code[k] = nbm.daily.code[nbm.daily.time.indexOf(start)] ?? daily.code[k]!;
  const f: Forecast = withDayChances({ ...base, current, hourly, daily, mixed: true, unthawed: undefined, deep }, null, now * 1000, own);
  for (const { k, start, end } of days) {
    // Rain is for the hour that ends: from the one after midnight up to the next midnight.
    const falls = time.flatMap((t, j) => (t > start && t <= end ? [j] : []));
    const amounts = falls.map((j) => hourly.precip[j]).filter(isNum);
    if (amounts.length) f.daily.precipSum[k] = amounts.reduce((a, b) => a + b, 0);
    // Sure to rain, and none of its hours or the Blend says so: then as in its likeliest hour.
    if ((f.daily.precipProbMax[k] ?? 0) >= SURE && !isWet(f.daily.code[k]!)) {
      const most = falls.reduce((a, b) => ((hourly.precipProb[b] ?? 0) > (hourly.precipProb[a] ?? 0) ? b : a), falls[0]!);
      f.daily.code[k] = wetCode(hourly.precip[most] ?? null, hourly.snowfall[most] ?? null, hourly.temp[most] ?? null);
    }
  }
  return f;
}
