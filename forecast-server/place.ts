/**
 * The forecast for one place in the shape every page of the app reads (lib/api/forecast-shape), from what was read
 * out of the runs. Pure. Where each value comes from is written down in README.md.
 */
import type { Forecast, Series } from "../src/lib/api/forecast-shape";
import { sunCrossings, sunPosition } from "../src/lib/astro/sun";
import { chancesByDay } from "../src/lib/day-chance";
import { offsetIn } from "../src/lib/nws-forecast";
import { feelsLike, humidity, pressureAt, uvIndex, windAt } from "./air";
import { gustOf, highOf, lowOf, windOf } from "./correct";
import { amounts, chances, HOUR, onHours } from "./series";
import type { Steps } from "./store";

/** What a run has for the place, by field (fields.ts); `began` in epoch seconds. */
export interface Part {
  began: number;
  fields: Map<string, Steps>;
}

export interface Place {
  lat: number;
  lon: number;
  /** The place's height and those of the Blend's and the HRRR's ground there (m). */
  elevation: number;
  ground: { blend: number; hrrr: number };
  timezone: string;
  utcOffsetSeconds: number;
  /** Local midnights: yesterday's, today's and so on, one more than there are days. */
  midnights: number[];
}

/** The clock of a place: yesterday, today and nine days more, as the app asks Open-Meteo for. `now` in epoch seconds. */
export function clockAt(timezone: string, now: number): Pick<Place, "timezone" | "utcOffsetSeconds" | "midnights"> {
  const utcOffsetSeconds = offsetIn(timezone, now);
  const today = Math.floor((now + utcOffsetSeconds) / 86_400);
  const midnights = Array.from({ length: 12 }, (_, k) => {
    const wall = (today + k - 1) * 86_400;
    return wall - offsetIn(timezone, wall - utcOffsetSeconds);
  });
  return { timezone, utcOffsetSeconds, midnights };
}

/** The sun's upper edge at the horizon, refraction included. */
const HORIZON = -0.833;
/** Ozone (Dobson units) while the GFS's isn't there: about the usual. */
const OZONE = 300;

/** Under this chance (%) nothing falls in an icon, and from `SURE` on something does; between them it goes by the amount. */
const SLIGHT = 20;
const SURE = 60;

/** Temperatures fall by this much (°C) for each metre up, as Open-Meteo has it too. */
const LAPSE = 0.0065;

const isNum = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const known = (s: Series, idx: readonly number[]) => idx.map((i) => s[i]).filter(isNum);
const skyOf = (cloud: number) => (cloud < 20 ? 0 : cloud < 50 ? 1 : cloud < 80 ? 2 : 3);

/** An hour's weather as a WMO code. Chances in %, amounts in mm and cm, `vis` in m. */
export function codeOf(h: { cloud: number | null; pop: number | null; storm: number | null; rain: number | null; snow: number | null; ice: number | null; temp: number | null; vis: number | null }): number | null {
  const { cloud, pop, storm, vis } = h;
  const rain = h.rain ?? 0;
  const snow = h.snow ?? 0;
  const ice = h.ice ?? 0;
  if (pop != null && pop >= SLIGHT) {
    if ((storm ?? 0) >= 40) return 95;
    if (pop >= SURE || rain >= 0.2 || snow >= 0.2 || ice >= 0.1) {
      // Ice is what people have to know about, so it comes before snow.
      if (ice >= 0.1) return ice >= 1 ? 67 : 66;
      if (snow > 0.05 || (h.temp ?? 10) <= 0) return snow >= 1.5 ? 75 : snow >= 0.5 ? 73 : 71;
      return rain >= 4 ? 65 : rain >= 1 ? 63 : 61;
    }
  }
  if (vis != null && vis < 1000) return 45;
  return cloud == null ? null : skyOf(cloud);
}

/** The first run that knows, hour by hour. */
const firstOf = (all: readonly Series[]): Series => all[0]!.map((v, i) => v ?? all.find((s) => s[i] != null)?.[i] ?? null);

/**
 * `runs`: the newest first; older ones only fill the hours before it began. `sky`: the GFS's pressure (hPa), cloud
 * layers (%) and ozone. `now` in epoch ms.
 */
export function makeForecast(at: Place, runs: readonly Part[], sky: Part | null, now: number): Forecast {
  const { lat, lon, elevation, midnights } = at;
  const newest = runs[0]!;
  const start = midnights[0]!;
  const end = midnights.at(-1)!;
  const time = Array.from({ length: Math.round((end - start) / HOUR) }, (_, i) => start + i * HOUR);
  const nowS = now / 1000;
  const from = (make: (p: Part) => Series) => firstOf(runs.map(make));
  const curve = (id: string, smooth = false) => from((p) => onHours(p.fields.get(id), p.began, time, smooth));
  const amount = (one: string, six: string) => from((p) => amounts(p.fields.get(one), p.fields.get(six), p.began, time));
  const chance = (one: string, six: string) => from((p) => chances(p.fields.get(one), p.fields.get(six), p.began, time));

  const warmer = (at.ground.blend - elevation) * LAPSE;
  const temp = curve("temp", true).map((v) => (v == null ? v : v + warmer));
  const dewPoint = curve("dew", true);
  const wind10 = curve("wind");
  const gust10 = curve("gust");
  const at80 = curve("wind80");
  const cloud = curve("cloud").map((v) => (v == null ? v : Math.min(100, Math.max(0, v))));
  const visibility = curve("vis");
  const precipProb = chance("pop1", "pop6").map((v) => (v == null ? v : Math.round(v)));
  const precip = amount("rain1", "rain6");
  const snowfall = amount("snow1", "snow6");
  const ice = amount("ice1", "ice6");
  const storm = chance("storm1", "storm6");
  const dir10 = from((p) => {
    const steps = p.fields.get("dir");
    return time.map((t) => {
      const h = t / HOUR - p.began / HOUR;
      // Not between two steps: halfway from 350° to 10° isn't 180°.
      for (const off of [0, 1, -1, 2, -2, 3]) if (steps?.has(h + off)) return Math.round(steps.get(h + off)!) % 360;
      return null;
    });
  });

  // Each day's figures, corrected, and its hours moved with them.
  const days = midnights.slice(0, -1);
  const today = days.reduce((k, t, i) => (t <= nowS ? i : k), 0);
  const inDay = days.map((d, k) => time.flatMap((t, i) => (t >= d && t < midnights[k + 1]! ? [i] : [])));
  const figure = days.map(() => ({ high: null as number | null, low: null as number | null, wind: null as number | null, gust: null as number | null }));
  /** The Blend's own high (or low) for a day: its 12 hours end at midnight (or noon) UTC. */
  const own = (id: "high" | "low", k: number) => {
    for (const [h, v] of newest.fields.get(id) ?? []) {
      const middle = newest.began + (h - 6) * HOUR;
      if (h >= 12 && middle >= days[k]! && middle < midnights[k + 1]!) return v + warmer;
    }
    return null;
  };
  const moveT = time.map(() => 0);
  const timesW = time.map(() => 1);
  const timesG = time.map(() => 1);
  days.forEach((_, k) => {
    const hours = inDay[k]!.filter((i) => k > today || time[i]! >= nowS - HOUR);
    if (k < today || !hours.length || known(temp, hours).length < hours.length) return;
    const ahead = k - today;
    const t = known(temp, hours);
    const [top, bottom] = [Math.max(...t), Math.min(...t)];
    // For today only what is still to come counts, and the hours know that best.
    const high = highOf(ahead, k > today ? own("high", k) : null, top);
    const low = lowOf(ahead, k > today ? own("low", k) : null, bottom);
    const range = top - bottom;
    // An hour is moved as far as its temperature is from the low to the high.
    for (const i of hours) moveT[i] = range > 0.1 ? low - bottom + ((temp[i]! - bottom) / range) * (high - top - low + bottom) : (high - top + low - bottom) / 2;
    const w = known(wind10, hours);
    const g = known(gust10, hours);
    if (!w.length || !g.length) return;
    const wind = windOf(ahead, Math.max(...w));
    const gust = Math.max(wind, gustOf(ahead, Math.max(...g)));
    // Calm hours stay calm: the strongest hour moves all the way, a still one not at all.
    for (const i of hours) {
      if (wind10[i] != null) timesW[i] = 1 + (wind / Math.max(0.1, Math.max(...w)) - 1) * (wind10[i]! / Math.max(0.1, Math.max(...w)));
      if (gust10[i] != null) timesG[i] = 1 + (gust / Math.max(0.1, Math.max(...g)) - 1) * (gust10[i]! / Math.max(0.1, Math.max(...g)));
    }
    figure[k] = { high, low, wind, gust };
  });
  const move = (s: Series, by: (v: number, i: number) => number): Series => s.map((v, i) => (v == null ? null : by(v, i)));
  const t2 = move(temp, (v, i) => v + moveT[i]!);
  const dew2 = move(dewPoint, (v, i) => Math.min(v, t2[i] ?? v));
  const w2 = move(wind10, (v, i) => Math.max(0, v * timesW[i]!));
  const g2 = move(gust10, (v, i) => Math.max(w2[i] ?? 0, v * timesG[i]!));
  const rh = move(dew2, (d, i) => (t2[i] == null ? NaN : Math.round(humidity(t2[i]!, d)))).map((v) => (isNum(v) ? v : null));
  const w80 = move(at80, (v, i) => Math.max(v, w2[i] ?? 0));
  const higher = (m: number) => move(w80, (v, i) => windAt(m, w2[i] ?? 0, v));
  const skyOn = (id: string) => (sky ? onHours(sky.fields.get(id), sky.began, time) : time.map(() => null));
  const pressureMsl = skyOn("msl");
  const ozone = skyOn("ozone");
  const uv = move(cloud, (c, i) => Math.round(uvIndex(time[i]!, lat, lon, elevation, ozone[i] ?? OZONE, c) * 20) / 20);

  const hourly: Forecast["hourly"] = {
    time,
    temp: t2,
    rh,
    dewPoint: dew2,
    feelsLike: move(t2, (t, i) => (rh[i] == null || w2[i] == null ? t : feelsLike(t, rh[i]!, w2[i]!))),
    precipProb,
    precip,
    snowfall,
    code: time.map((_, i) => codeOf({ cloud: cloud[i]!, pop: precipProb[i]!, storm: storm[i]!, rain: precip[i]!, snow: snowfall[i]!, ice: ice[i]!, temp: t2[i]!, vis: visibility[i]! })),
    pressureMsl,
    surfacePressure: move(pressureMsl, (p, i) => pressureAt(p, elevation, t2[i] ?? 15)),
    cloud,
    cloudLow: skyOn("low"),
    cloudMid: skyOn("mid"),
    cloudHigh: skyOn("top"),
    visibility,
    wind10: w2,
    wind80: w80,
    wind120: higher(120),
    wind180: higher(180),
    dir10,
    // The Blend gives the same direction at 80 m as at 10 m.
    dir80: dir10,
    dir120: dir10,
    dir180: dir10,
    gust10: g2,
    uv,
    isDay: time.map((t) => (sunPosition(new Date(t * 1000), lat, lon).altitude > HORIZON ? 1 : 0)),
    cape: curve("cape"),
  };

  const i = Math.max(0, Math.min(time.length - 1, Math.floor((nowS - start) / HOUR)));
  const between = (s: Series) => {
    const [a, b] = [s[i] ?? null, s[i + 1] ?? null];
    return a != null && b != null ? a + ((b - a) * (nowS - time[i]!)) / HOUR : a;
  };
  const current: Forecast["current"] = {
    time: Math.floor(nowS),
    temp: between(t2),
    rh: between(rh),
    feelsLike: between(hourly.feelsLike),
    isDay: sunPosition(new Date(now), lat, lon).altitude > HORIZON ? 1 : 0,
    precip: precip[i + 1] ?? null,
    code: hourly.code[i + 1] ?? hourly.code[i] ?? null,
    cloud: between(cloud),
    pressureMsl: between(pressureMsl),
    surfacePressure: between(hourly.surfacePressure),
    windSpeed: between(w2),
    windDir: dir10[i] ?? null,
    windGust: between(g2),
  };

  const most = (s: Series, idx: readonly number[]) => (known(s, idx).length ? Math.max(...known(s, idx)) : null);
  const least = (s: Series, idx: readonly number[]) => (known(s, idx).length ? Math.min(...known(s, idx)) : null);
  const wider = (best: (...v: number[]) => number, ...v: (number | null)[]) => (v.some(isNum) ? best(...v.filter(isNum)) : null);
  const suns = days.map((d, k) => {
    const all = sunCrossings(new Date(d * 1000), (midnights[k + 1]! - d) / HOUR, lat, lon, HORIZON);
    const [rise, set] = [true, false].map((up) => all.find((c) => c.rising === up)?.time.getTime());
    return [rise == null ? null : Math.round(rise / 1000), set == null ? null : Math.round(set / 1000)] as const;
  });
  // Totals and chances are for the hour that ends: midnight's belong to the day before.
  const over = days.map((d, k) => time.flatMap((t, j) => (t > d && t <= midnights[k + 1]! ? [j] : [])));
  const sum = (s: Series, idx: readonly number[]) => (known(s, idx).length ? known(s, idx).reduce((a, b) => a + b, 0) : null);
  const nowIn = (k: number, v: number | null) => (k === today ? v : null);
  const daily: Forecast["daily"] = {
    time: days,
    code: days.map((_, k) => dayCode(hourly.code, k === today ? over[k]!.filter((j) => time[j]! > nowS - HOUR) : over[k]!)),
    tMax: days.map((_, k) => wider(Math.max, figure[k]!.high, most(t2, inDay[k]!), nowIn(k, current.temp))),
    tMin: days.map((_, k) => wider(Math.min, figure[k]!.low, least(t2, inDay[k]!), nowIn(k, current.temp))),
    sunrise: suns.map((s) => s[0]),
    sunset: suns.map((s) => s[1]),
    uvMax: days.map((_, k) => most(uv, inDay[k]!)),
    precipSum: days.map((_, k) => sum(precip, over[k]!)),
    precipProbMax: days.map((_, k) => most(precipProb, over[k]!)),
    windMax: days.map((_, k) => wider(Math.max, figure[k]!.wind, most(w2, inDay[k]!), nowIn(k, current.windSpeed))),
    gustMax: days.map((_, k) => wider(Math.max, figure[k]!.gust, most(g2, inDay[k]!), nowIn(k, current.windGust))),
    windDir: days.map((_, k) => mainDirection(w2, dir10, inDay[k]!)),
    daylight: suns.map(([a, b]) => (a != null && b != null && b > a ? b - a : null)),
  };
  daily.precipProbMax = chancesByDay(daily, time, precipProb, nowS);

  return { lat, lon, elevation, timezone: at.timezone, utcOffsetSeconds: at.utcOffsetSeconds, fetchedAt: now, current, hourly, daily, minutely15: null, source: "own", dayChances: true };
}

/** A day's weather: what falls, if anything does in at least an hour of it, or else its usual sky. */
function dayCode(codes: Series, idx: readonly number[]): number | null {
  const all = known(codes, idx);
  if (!all.length) return null;
  const wet = all.filter((c) => c >= 51);
  if (wet.length) return Math.max(...wet);
  const sky = all.filter((c) => c < 45).sort((a, b) => a - b);
  return sky.length ? sky[sky.length >> 1]! : 45;
}

/** The way the wind mostly comes from, its strong hours counting more. */
function mainDirection(speed: Series, dir: Series, idx: readonly number[]): number | null {
  let x = 0;
  let y = 0;
  for (const i of idx) {
    if (speed[i] == null || dir[i] == null) continue;
    x += speed[i]! * Math.sin((dir[i]! * Math.PI) / 180);
    y += speed[i]! * Math.cos((dir[i]! * Math.PI) / 180);
  }
  return x || y ? Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) : null;
}
