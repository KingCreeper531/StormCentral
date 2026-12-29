/**
 * How fast bare skin can freeze, from the National Weather Service's wind chill chart ("Effective 11/01/01",
 * weather.gov/media/safety/windchillchart3.pdf; the rules are on weather.gov/safety/cold-wind-chill-chart).
 */
import type { Forecast } from "./api/open-meteo";
import type { WeatherAlert } from "./api/types";
import { convertTemp, convertWind } from "./weather/units";

export type Minutes = 30 | 10 | 5;

/** The formula holds "at or below 50°F and wind speeds above 3 mph"; the wind is the one at 33 feet. */
const HOLDS_TO_F = 50;
const CALM_MPH = 3;

/** °F: "35.74 + 0.6215T - 35.75(V^0.16) + 0.4275T(V^0.16)". With less wind, and in the warm, the air's own temperature. */
export function windChill(tempC: number, windMs: number): number {
  const t = convertTemp(tempC, "F");
  const mph = convertWind(windMs, "mph");
  if (t > HOLDS_TO_F || mph <= CALM_MPH) return t;
  const v = mph ** 0.16;
  return 35.74 + 0.6215 * t - 35.75 * v + 0.4275 * t * v;
}

/**
 * The chart's "Frostbite Times", read from its colours: for each wind (mph) the warmest temperature (°F) in the 30, the
 * 10 and the 5 minute zone. The chart ends at -45 °F: at 5 and 10 mph it has no 5 minutes.
 */
const CHART: readonly (readonly [mph: number, in30: number, in10: number, in5: number])[] = [
  [5, -10, -40, -Infinity],
  [10, -5, -25, -Infinity],
  [15, 0, -20, -40],
  [20, 0, -15, -35],
  [25, 0, -10, -30],
  [30, 5, -10, -25],
  [35, 5, -5, -20],
  [40, 5, -5, -20],
  [45, 5, -5, -15],
  [50, 5, -5, -15],
  [55, 10, 0, -15],
  [60, 10, 0, -10],
];
/** °F: -5 °F comes back from °C as -4.9999. */
const ROUNDING = 0.01;
const ZONES: readonly [column: 1 | 2 | 3, minutes: Minutes][] = [[3, 5], [2, 10], [1, 30]];

/** How long until bare skin can freeze, as the chart has it, or null outside its zones. */
export function frostbiteMinutes(tempC: number, windMs: number): Minutes | null {
  const t = convertTemp(tempC, "F");
  const mph = Math.min(60, convertWind(windMs, "mph"));
  const above = CHART.findIndex(([v]) => v >= mph);
  if (above === 0) {
    // Less wind than the chart begins with: the same zone at the same wind chill as in its first row.
    const chill = windChill(tempC, windMs);
    const first = CHART[0]!;
    return ZONES.find(([k]) => chill <= Math.round(windChill(((first[k] - 32) * 5) / 9, 5 / 2.236936)))?.[1] ?? null;
  }
  const [low, high] = [CHART[above - 1]!, CHART[above]!];
  const part = (mph - low[0]) / (high[0] - low[0]);
  // Between two rows in proportion; the 5 minutes begin with the row that first has them.
  const from = (k: 1 | 2 | 3) => (part > 0.999 ? high[k] : low[k] === -Infinity ? low[k] : low[k] + part * (high[k] - low[k]));
  return ZONES.find(([k]) => t <= from(k) + ROUNDING)?.[1] ?? null;
}

/* ---------- The hours of a forecast ---------- */

/** From epoch ms to epoch ms, and how bad it gets. */
export interface Spell<T> {
  from: number;
  to: number;
  worst: T;
  /** It begins as bad as it gets, and stays so. */
  even: boolean;
}

const HOUR = 3_600_000;
/** What begins later than this is not today's any more. */
const AHEAD = 12 * HOUR;
/** A saved forecast older than this isn't put into words (as in lib/weather/sentences). */
const OLDEST = 24 * HOUR;

/**
 * The hours from now on, or beginning within half a day, for which `level` has a value (higher is worse). A single hour
 * without one doesn't end them.
 */
export function spellOf(f: Pick<Forecast, "fetchedAt" | "hourly">, now: number, level: (i: number) => number | null): Spell<number> | null {
  if (!(now - f.fetchedAt <= OLDEST)) return null;
  const at = (i: number) => f.hourly.time[i]! * 1000;
  const hours = f.hourly.time.length;
  let i = 0;
  while (i < hours && at(i) + HOUR <= now) i++;
  for (;;) {
    while (i < hours && at(i) <= now + AHEAD && level(i) === null) i++;
    const first = i < hours && at(i) <= now + AHEAD ? level(i) : null;
    if (first === null) return null;
    const from = at(i);
    let last = i;
    let worst = first;
    let even = true;
    for (let k = i + 1; k < hours && k <= last + 2 && at(k) - at(k - 1) === HOUR; k++) {
      const v = level(k);
      if (v === null) continue;
      last = k;
      if (v !== worst) even = false;
      worst = Math.max(worst, v);
    }
    // One hour to come only touches it: on 13 of 16 such mornings it didn't come true. What comes behind it may be more.
    if (last > i || from <= now) return { from, to: at(last) + HOUR, worst, even };
    i++;
  }
}

/** When bare skin can freeze today or tonight, and how fast at the worst. */
export function frostbiteSpell(f: Forecast, now: number): Spell<Minutes> | null {
  const { temp, wind10 } = f.hourly;
  const spell = spellOf(f, now, (i) => {
    // In Canada the colder of the two forecasts: with the mix there, wind chill hasn't been measured.
    const minutes = temp[i] == null || wind10[i] == null ? null : frostbiteMinutes(Math.min(temp[i]!, f.bare?.[i] ?? Infinity), wind10[i]!);
    return minutes && -minutes;
  });
  return spell && { ...spell, worst: -spell.worst as Minutes };
}

/** What an alert is about, by its name, and by its words: a Winter Storm Warning may name a frostbite time of its own. */
export interface About {
  event: RegExp;
  text: RegExp;
}
type OfAlert = Pick<WeatherAlert, "event" | "description" | "onset" | "effective" | "ends" | "expires"> & Partial<Pick<WeatherAlert, "instruction">>;

/** An official alert that speaks of the cold or the heat comes first: ours says nothing when it covers any of the hours. */
export const officially = (alerts: readonly OfAlert[], about: About, { from, to }: { from: number; to: number }) =>
  alerts.some(
    (a) =>
      (about.event.test(a.event) || about.text.test(`${a.description} ${a.instruction ?? ""}`)) && Date.parse(a.onset ?? a.effective) < to && Date.parse(a.ends ?? a.expires) > from,
  );
/** Wind Chill, Extreme Cold and Cold Weather alerts; not the Freeze Warning, which is for plants and pipes. The words can be broken over two lines. */
export const COLD_ALERT: About = { event: /wind chill|\bcold\b/i, text: /frostbite|wind\s+chill/i };
