/**
 * The forecast for one place in the shape every page of the app reads (lib/api/forecast-shape), from what was read
 * out of the runs. Pure. Where each value comes from is written down in README.md.
 */
import type { Forecast, Series } from "../src/lib/api/forecast-shape";
import { sunPosition } from "../src/lib/astro/sun";
import { sunCrossings } from "../src/lib/astro/sun-day";
import { withDayChances } from "../src/lib/day-chance";
import { offsetIn } from "../src/lib/nws-grid";
import { feelsLike, humidity, pressureAt, uvIndex, windAt } from "./air";
import { type Day, gustOf, highMoved, highOf, LAPSE, lowOf, seasonOf, tempAt, windAtHour, windOf } from "./correct";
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

/** Hours on either side of a day's top or bottom that are bent towards it. */
const BEND = 3;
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

/**
 * `runs`: the newest first. Each fills the hours that the ones before it don't have: a full run those beyond the
 * 36 hours of a newer update, and older ones the hours gone by. `sky`: the GFS's pressure (hPa), cloud
 * layers (%), ozone and temperature (°C) with the height of its ground. `now` in epoch ms.
 */
export function makeForecast(at: Place, runs: readonly Part[], sky: Part | null, now: number): Forecast {
  const { lat, lon, elevation, midnights } = at;
  const newest = runs[0]!;
  const start = midnights[0]!;
  const end = midnights.at(-1)!;
  const time = Array.from({ length: Math.round((end - start) / HOUR) }, (_, i) => start + i * HOUR);
  const nowS = now / 1000;
  const lasts = runs.map((p) => p.began + HOUR * Math.max(0, ...(p.fields.get("temp")?.keys() ?? [])));
  /** Hour by hour the newest run that knows. */
  const from = (make: (p: Part, time: readonly number[]) => Series): Series => {
    const all = make(newest, time);
    for (const [k, p] of runs.entries()) {
      if (k === 0) continue;
      const missing = all.findIndex((v) => v == null);
      if (missing < 0) break;
      const on = time.slice(missing).filter((t) => t <= lasts[k]!);
      make(p, on).forEach((v, i) => (all[missing + i] ??= v));
    }
    return all;
  };
  const curve = (id: string, smooth = false) => from((p, on) => onHours(p.fields.get(id), p.began, on, smooth));
  const amount = (one: string, six: string) => from((p, on) => amounts(p.fields.get(one), p.fields.get(six), p.began, on));
  const chance = (one: string, six: string) => from((p, on) => chances(p.fields.get(one), p.fields.get(six), p.began, on));

  const plus = (s: Series, by: number) => s.map((v) => (v == null ? null : v + by));
  const blend = { temp: curve("temp", true), wind: curve("wind"), gust: curve("gust") };
  const dewPoint = curve("dew", true);
  // The HRRR is for what is still to come; about the hours gone by the Blend's next run knows better.
  const model = (id: string, smooth = false) => from((p, on) => onHours(p.fields.get(id), p.began, on, smooth)).map((v, i) => (time[i]! > newest.began ? v : null));
  const hrrr = { temp: plus(model("hrrr-temp", true), (at.ground.hrrr - at.ground.blend) * LAPSE), wind: model("hrrr-wind"), gust: model("hrrr-gust") };
  const at80 = curve("wind80");
  const cloud = curve("cloud").map((v) => (v == null ? v : Math.min(100, Math.max(0, v))));
  const visibility = curve("vis");
  const precipProb = chance("pop1", "pop6").map((v) => (v == null ? v : Math.round(v)));
  const precip = amount("rain1", "rain6");
  const snowfall = amount("snow1", "snow6");
  const ice = amount("ice1", "ice6");
  const storm = chance("storm1", "storm6");
  const dir10 = from((p, on) => {
    const steps = p.fields.get("dir");
    return on.map((t) => {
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
    for (const { began, fields } of runs) {
      for (const [h, v] of fields.get(id) ?? []) {
        const middle = began + (h - 6) * HOUR;
        if (h >= 12 && middle >= days[k]! && middle < midnights[k + 1]!) return v;
      }
    }
    return null;
  };
  const gfsTemp = sky ? plus(onHours(sky.fields.get("temp"), sky.began, time, true), ((sky.fields.get("ground")?.values().next().value ?? at.ground.blend) - at.ground.blend) * LAPSE) : null;
  const season = seasonOf(now);
  const hoursTo = time.map((t) => (t - nowS) / HOUR);
  const temp = blend.temp.map((v, i) => (v == null ? null : tempAt(hoursTo[i]!, v, hrrr.temp[i]!)));
  const w2 = blend.wind.map((v, i) => (v == null ? null : windAtHour(hoursTo[i]!, v, hrrr.wind[i]!)));
  const gust = blend.gust.map((v, i) => (v == null ? null : Math.max(v, hrrr.gust[i] == null ? v : (v + hrrr.gust[i]!) / 2)));
  const t2 = [...temp];
  const g2 = [...gust];
  days.forEach((_, k) => {
    // Of today only what is still to come.
    const hours = inDay[k]!.filter((i) => time[i]! > nowS);
    if (k < today || !hours.length || [blend.temp, blend.wind, blend.gust].some((s) => known(s, hours).length < hours.length)) return;
    const ahead = k - today;
    const of = ({ temp: t, wind: w, gust: g }: typeof blend) => ({ high: Math.max(...known(t, hours)), low: Math.min(...known(t, hours)), wind: Math.max(...known(w, hours)), gust: Math.max(...known(g, hours)) });
    const whole = [hrrr.temp, hrrr.wind, hrrr.gust].every((s) => known(s, hours).length >= 0.95 * hours.length);
    const gfs = gfsTemp && known(gfsTemp, hours);
    const day: Day = {
      ...of(blend),
      ownHigh: k > today ? own("high", k) : null,
      ownLow: k > today ? own("low", k) : null,
      hrrr: whole ? of(hrrr) : null,
      gfsHigh: gfs && gfs.length >= 0.95 * hours.length ? Math.max(...gfs) : null,
      season,
    };
    const [high, low] = [highOf(ahead, day), lowOf(ahead, day)];
    const wind = windOf(ahead, day);
    figure[k] = { high, low, wind, gust: Math.max(wind, gustOf(ahead, day)) };

    // The hours around the warmest and the coldest one are bent towards the day's figures, so both say the same.
    const top = hours.reduce((a, i) => (temp[i]! > temp[a]! ? i : a));
    const bottom = hours.reduce((a, i) => (temp[i]! < temp[a]! ? i : a));
    for (const [i0, by] of [[top, high - temp[top]!], [bottom, low - temp[bottom]!]] as const) {
      for (const i of hours) t2[i] = t2[i]! + by * Math.max(0, 1 - Math.abs(i - i0) / BEND);
    }
    for (const i of hours) t2[i] = i === top ? high : i === bottom ? low : Math.min(high, Math.max(low, t2[i]!));
    // The strongest gust is the day's; the weaker an hour's, the less it's moved.
    const strongest = Math.max(0.1, ...known(gust, hours));
    for (const i of hours) g2[i] = gust[i]! * (1 + (figure[k]!.gust! / strongest - 1) * (gust[i]! / strongest));
  });
  // All of that is on the grid's ground. From there to the place itself: the warmer an hour of its day, the more.
  const highBy = highMoved(at.ground.blend - elevation);
  days.forEach((_, k) => {
    const all = known(t2, inDay[k]!);
    const [low, range] = [Math.min(...all), Math.max(...all) - Math.min(...all)];
    for (const i of inDay[k]!) if (t2[i] != null) t2[i] = t2[i]! + highBy * (range > 0.1 ? (t2[i]! - low) / range : 0.5);
    const day = figure[k]!;
    if (day.high != null) day.high += highBy * (range > 0.1 ? Math.min(1, (day.high - low) / range) : 0.5);
    if (day.low != null && range <= 0.1) day.low += highBy * 0.5;
  });
  const move = (s: Series, by: (v: number, i: number) => number): Series => s.map((v, i) => (v == null ? null : by(v, i)));
  g2.forEach((v, i) => (g2[i] = v == null ? null : Math.max(v, w2[i] ?? 0)));
  const dew2 = move(dewPoint, (v, i) => Math.min(v, t2[i] ?? v));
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
    // No page asks a forecast for it.
    cape: time.map(() => null),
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
  // The days' chances come from the hours by the app's own rule, so the page says the same as they pass.
  return withDayChances({ lat, lon, us: true, elevation, timezone: at.timezone, utcOffsetSeconds: at.utcOffsetSeconds, fetchedAt: now, current, hourly, daily, minutely15: null, source: "own" });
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
