/**
 * Canada's temperatures with NOAA's National Blend mixed in, as in the US (./us-mix), where the Blend's map reaches: the
 * south of the country, with Halifax and Prince Edward Island, without Cape Breton, Newfoundland and the North.
 *
 * The US weights were tried there unchanged, by a rule written beforehand: on 27 days in the fall and 37 in spring and
 * summer 2026, at 110 stations, highs came 0.65 and 1.39 °F nearer than the best match and lows 0.78 and 0.87, on every
 * day ahead up to a week (branch forecast-proof-data, canada-mix/), and 1.08 and 1.33 on 22 days of a winter. Rain, snow, wind and the sky stay the best match's:
 * their chances, amounts and icons go together and weren't measured there. What is at hand stays as it is too.
 *
 * Pure, and runs in the Android background runner too.
 */
import type { Forecast } from "./api/forecast-shape";
import { isIce } from "./day-chance";
import { baseShare, BEND, type Blend, COLD_DAYS, type HighMix, humidity, inCold, LAPSE, type Mix, stepFor, TODAY, toHeight } from "./us-mix";

const HOUR = 3600;
const isNum = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** °C from which snow isn't believed any more, and up to which rain freezes (33 °F). */
const SNOWS_TO = 3;
const FREEZES_TO = 0.5;
/** The temperatures a word goes with: rain, freezing rain, snow. Thunder and a dry sky go with any. */
function holds(code: number | null | undefined): [least: number, most: number] {
  if (code == null || code < 51 || code >= 95) return [-Infinity, Infinity];
  if (isIce(code)) return [-Infinity, FREEZES_TO];
  return (code >= 71 && code <= 77) || code === 85 || code === 86 ? [-Infinity, SNOWS_TO] : [FREEZES_TO, Infinity];
}
/**
 * How far an hour may be moved beside its words, which stay the best match's: what fell up to it, and what falls from it
 * on, as the page shows it. Snow at 38° or freezing rain at 43° would deny itself. Where the best match is past that line
 * already, no further.
 */
function heldTo(was: number, by: number, codes: readonly (number | null | undefined)[]): number {
  for (const [least, most] of codes.map(holds)) by = by < 0 ? Math.max(by, Math.min(0, least - was)) : Math.min(by, Math.max(0, most - was));
  return by;
}
/** The Blend has no height for open water: 0, on a lake far below its own. A town on the shore can lie at 0 too, but not so far above it. */
const LAKES_FROM_M = 70;
const onWater = (ground: number | null | undefined, height: number | null | undefined) => ground === 0 && isNum(height) && (height <= 0 || height > LAKES_FROM_M);

// The Blend's grid: Lambert's projection, one parallel at 25° N, in meters around 95° W (its corners at 19.229° N 126.277° W and 54.373° N 59.043° W).
const RADIUS = 6_371_200;
const RAD = Math.PI / 180;
const CONE = Math.sin(25 * RAD);
const flat = (lat: number, lon: number) => {
  const wide = (phi: number) => Math.tan(Math.PI / 4 + phi / 2) ** CONE;
  const r = (RADIUS * Math.cos(25 * RAD) * wide(25 * RAD)) / CONE / wide(lat * RAD);
  const turn = CONE * (lon + 95) * RAD;
  return { x: r * Math.sin(turn), y: -r * Math.cos(turn) };
};
const SOUTHWEST = flat(19.228985, -126.27699);
const NORTHEAST = flat(54.372913, -59.042786);
/** The mix fades over this many meters inside the map's edge, so that neighbors on either side don't see two forecasts. */
const FADE_M = 50_000;

/** How much of the mix a place gets: 0 outside the Blend's map, 1 from `FADE_M` inside it. */
export function blendShare(lat: number, lon: number): number {
  const { x, y } = flat(lat, lon);
  const inside = Math.min(x - SOUTHWEST.x, NORTHEAST.x - x, y - SOUTHWEST.y, NORTHEAST.y - y);
  return Math.min(1, Math.max(0, inside / FADE_M));
}

/** Whether a place that isn't in the 48 states gets it: Canada, roughly. Alaska's southeast lies beyond the map. */
export const canadaMixed = (lat: number, lon: number): boolean => lat > 41.6 && lon > -141 && lon < -52 && blendShare(lat, lon) > 0;

/** The best match with the Blend in its temperatures. `share`: how much of the change is made (`blendShare`). */
export function mixCanada(base: Forecast, nbm: Blend, share: number, now = base.fetchedAt / 1000): Forecast {
  const h = base.hourly;
  const time = h.time;
  const at = new Map(nbm.hourly.time.map((t, i) => [t, i]));
  const raw = time.map((t) => nbm.hourly.temp[at.get(t) ?? -1] ?? null);
  // A late or broken Blend isn't used at all.
  const next = time.filter((t, i) => t > now - HOUR && t <= now + 24 * HOUR && isNum(raw[i])).length;
  // The corrections were made on land.
  if (!(share > 0) || next < 24 || onWater(nbm.ground, base.elevation)) return base;
  const shift = isNum(nbm.ground) && isNum(base.elevation) ? LAPSE * (nbm.ground - base.elevation) : 0;
  const own = toHeight(raw, shift);
  const has = own.map((v, i) => isNum(v) && isNum(h.temp[i]));
  /** The hours: the best match's now, then more and more the Blend's, as in the US from six hours on. */
  const near = (ahead: number) => (ahead >= 6 ? baseShare(ahead) : ahead <= 0 ? 1 : 1 - ((1 - baseShare(6)) * ahead) / 6);
  const temp = time.map((t, i) => (has[i] ? near((t - now) / HOUR) * h.temp[i]! + (1 - near((t - now) / HOUR)) * own[i]! : (h.temp[i] ?? null)));

  const d = base.daily;
  const [tMax, tMin] = [[...d.tMax], [...d.tMin]];
  const today = d.time.reduce((k, t, i) => (t <= now ? i : k), 0);
  const bend = time.map(() => 0);
  const plan = d.time.flatMap((start, k) => {
    const end = d.time[k + 1] ?? start + 24 * HOUR;
    const hours = time.flatMap((t, i) => (t >= start && t < end ? [i] : []));
    if (k < today || hours.length < 23 || !hours.every((i) => has[i])) return [];
    const most = (s: (number | null)[], best: (...v: number[]) => number) => best(...hours.map((i) => s[i]!));
    const day = (which: "high" | "low", best: (...v: number[]) => number) => {
      const i = hours.find((j) => temp[j] === most(temp, best))!;
      const [a, b] = [most(raw, best) + (which === "high" ? shift : 0), most(h.temp, best)];
      const of = (m: Mix | HighMix) => {
        const whole = m.nbm * a + m.base * b + m.add;
        return "warmer" in m && k - today <= COLD_DAYS ? whole - m.warmer * (1 - inCold(whole - m.warmer)) : whole;
      };
      // Today's stay the best match's where they've been or are at hand, and are the mix's from four hours before them on.
      const ahead = k > today ? 1 : Math.min(1, Math.max(0, (time[i]! - now) / (4 * HOUR)));
      const figure = ahead * of(k > today ? stepFor(k - today)[which] : TODAY[which].ahead) + (1 - ahead) * (which === "high" ? (d.tMax[k] ?? b) : (d.tMin[k] ?? b));
      const v = best(figure, temp[i]!);
      const whole = (j: number) => Math.min(1, Math.max(0, (time[j]! - now) / (BEND * HOUR)));
      for (let j = Math.max(0, i - BEND + 1); j < Math.min(time.length, i + BEND); j++) if (has[j]) bend[j]! += (v - temp[i]!) * (1 - Math.abs(j - i) / BEND) * whole(j);
      return { i, v };
    };
    return [{ k, hours, high: day("high", Math.max), low: day("low", Math.min) }];
  });
  if (!plan.length) return base;
  const moved = temp.map((v, i) => (isNum(v) ? v + bend[i]! : v));
  for (const { hours, high, low } of plan)
    for (const i of hours) {
      if (time[i]! < now) moved[i] = h.temp[i]!;
      else moved[i] = i === high.i && time[i]! - now >= BEND * HOUR ? high.v : i === low.i && time[i]! - now >= BEND * HOUR ? low.v : Math.min(high.v, Math.max(low.v, moved[i]!));
    }
  const part = (from: number, to: number) => from + share * (to - from);
  const hourly = { ...h, temp: moved.map((v, i) => (has[i] && isNum(v) ? part(h.temp[i]!, v) : (h.temp[i] ?? null))) };
  const free = hourly.temp;
  hourly.temp = free.map((v, i) => (isNum(v) && isNum(h.temp[i]) ? h.temp[i]! + heldTo(h.temp[i]!, v - h.temp[i]!, [h.code[i], h.code[i + 1]]) : v));
  const held = hourly.temp.map((v, i) => isNum(v) && Math.abs(v - free[i]!) > 1e-9);
  const by = hourly.temp.map((v, i) => (isNum(v) && isNum(h.temp[i]) ? v - h.temp[i]! : 0));
  hourly.feelsLike = h.feelsLike.map((v, i) => (isNum(v) ? v + by[i]! : v));
  // As moist as it was: the dew point stays, but never above the temperature.
  hourly.dewPoint = h.dewPoint.map((v, i) => (isNum(v) && isNum(hourly.temp[i]) ? Math.min(v, hourly.temp[i]!) : v));
  hourly.rh = h.rh.map((v, i) => (by[i] && isNum(hourly.temp[i]) && isNum(hourly.dewPoint[i]) ? humidity(hourly.temp[i]!, hourly.dewPoint[i]!) : v));
  for (const { k, hours, high, low } of plan) {
    // A day's figures are its hours'. Today's may have been reached between two of them, unless its words hold an hour back.
    const inHours = (best: (...v: number[]) => number) => best(...hours.map((i) => hourly.temp[i]!));
    const only = k > today || hours.some((i) => held[i]);
    tMax[k] = only ? inHours(Math.max) : Math.max(part(d.tMax[k] ?? high.v, high.v), inHours(Math.max));
    tMin[k] = only ? inHours(Math.min) : Math.min(part(d.tMin[k] ?? low.v, low.v), inHours(Math.min));
  }
  if (isNum(base.current.temp) && isNum(tMax[today]) && isNum(tMin[today])) {
    tMax[today] = Math.max(tMax[today]!, base.current.temp);
    tMin[today] = Math.min(tMin[today]!, base.current.temp);
  }
  // How soon skin freezes goes by the colder of the two (lib/cold): wind chill hasn't been measured with the mix.
  return { ...base, hourly, daily: { ...d, tMax, tMin }, blended: true, bare: h.temp };
}
