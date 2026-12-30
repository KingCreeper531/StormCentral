/**
 * The chance that it rains or snows at some time of a day, from the chances of its hours.
 *
 * Open-Meteo's own figure for a day is its largest hourly one, and that runs far too low: "30%" for tomorrow was
 * followed by rain on 57 of 100 days. In the contiguous US the hourly chances are those of NOAA's National Blend: one
 * for every hour at first, and from about a day and a half on one for every six hours, repeated in each of them. The
 * weights below were fitted on 82 days from December 2024 to December 2026 at 168 airports. On 41 other days, "30%"
 * for tomorrow meant 30 of 100, and 31 of 100 for the days after it up to a week ahead; days 8 and 9 weren't tested.
 * Those figures are from before `PART`, which was tested for the day after tomorrow only: on 7,297 airport days it
 * said 24 of 100 on average where 25 were wet, and came closer than counting every six hours in full.
 *
 * Runs in the Android background runner too.
 */
import type { Forecast } from "./api/open-meteo";
import { withDayCodes } from "./day-code";
import { isSky, moreCloud, skyCode, withSky } from "./weather/sky";
import { withoutWarmSnow } from "./weather/warm-snow";
import { in48 } from "./us-outline";

/** What this takes of a forecast. */
type Chances = Pick<Forecast, "lat" | "lon" | "us" | "fetchedAt" | "source" | "hoursTo" | "codes" | "mixed" | "unthawed"> & {
  hourly: Pick<Forecast["hourly"], "time" | "precipProb" | "code"> & Partial<Pick<Forecast["hourly"], "cloud" | "isDay" | "precip" | "snowfall" | "temp">>;
  daily: Pick<Forecast["daily"], "time" | "precipProbMax" | "code">;
  current?: Forecast["current"];
};

/** How much the largest chance counts, how much the chance that any hour is wet, and a constant (log-odds). */
type Weights = readonly [most: number, any: number, add: number];

/** By days ahead: today, 1, 2, 3, 4 and 5, 6 on. */
const WEIGHTS: readonly Weights[] = [
  [0.845, 0.479, 0.463],
  [0.589, 0.596, -0.098],
  [0.385, 0.584, -0.299],
  [0.124, 0.75, -0.526],
  [0.134, 0.735, -0.524],
  [0.143, 0.712, -0.5],
];
const weightsFor = (ahead: number) => WEIGHTS[ahead <= 4 ? ahead : ahead === 5 ? 4 : 5]!;

/** Chances (%) from here on are worth a word or a figure. */
export const SOME_CHANCE = 20;
/**
 * Only under this (%) does the page say "no rain", "dry"; from here to `SOME_CHANCE` it's "little chance of rain". Counted
 * at 849 US airports on 240 random days: a chance of 2 to 4% was followed by rain or snow on 2 of 100 days, 5 to 9% on 6.
 */
export const NO_CHANCE = 5;
/** The same where a day's chance is its largest hour's: there 5 to 19% was followed by rain on 26 of 100 days for the rest of today, 19 tomorrow. */
const SOME_ELSEWHERE = 10;
/** Weather codes from here on are rain, snow or a storm (lib/weather/wmo). */
const WET_CODE = 51;
/** Freezing drizzle and rain: an hour keeps it whatever the chance. */
export const isIce = (code: number) => [56, 57, 66, 67].includes(code);
export const isSnow = (code: number) => [71, 73, 75, 77, 85, 86].includes(code);
/** An hour or two of ice under this chance (%) aren't in the day's name or words. */
export const ICE_SAID = 10;
const SLIGHT_HOURS = 2;
/**
 * Thunderstorms: named whatever the chance too. At 60 US airports in July 2025 and 2026 thunder came within an hour of 26 of
 * 101 hours that had such a code and a chance of rain under 20%; without the code of 9 in 100 on the same days.
 */
export const isStorm = (code: number | null | undefined): code is number => (code ?? 0) >= 95;
/** Either of them. */
export const danger = (code: number | null) => isStorm(code) || isIce(code!);
const HOUR = 3600;
/** The six hours an hour's end (epoch seconds) is in: they end at 0, 6, 12 and 18 UTC. */
const sixHours = (time: number) => Math.ceil(time / (6 * HOUR));

/**
 * Of 1,464 six-hour spells with rain, 41 in 100 had some in their first or last hour, and 56 in their first or last
 * two. A day that begins or ends inside six hours counts that much of their figure: the rest is its neighbour's rain.
 */
const PART: Record<number, number> = { 1: 0.41, 2: 0.56 };

const logOdds = (p: number) => {
  const q = Math.min(0.99, Math.max(0.01, p));
  return Math.log(q / (1 - q));
};

/**
 * From hourly chances (0..100), each for the hour that ends at its time (epoch seconds); null without any.
 * `sixHourly`: from when on they are six-hour figures, each repeated in all of its hours.
 */
export function chanceOf(hours: readonly { time: number; chance: number | null }[], sixHourly: number, ahead: number): number | null {
  let most = 0;
  let dry = 1;
  let known = false;
  for (let i = 0, n = 1; i < hours.length; i += n) {
    const { time, chance } = hours[i]!;
    n = 1;
    if (time > sixHourly) while (hours[i + n]?.chance === chance && sixHours(hours[i + n]!.time) === sixHours(time)) n++;
    if (chance == null) continue;
    known = true;
    const p = (chance / 100) * (time > sixHourly ? (PART[n] ?? 1) : 1);
    most = Math.max(most, p);
    dry *= 1 - p;
  }
  if (!known) return null;
  const [a, b, c] = weightsFor(ahead);
  const p = 1 / (1 + Math.exp(-(a * logOdds(most) + b * logOdds(1 - dry) + c)));
  // Between its wettest hour and what the hours would add up to if none had to do with another: one hour alone is itself.
  return Math.round(100 * Math.max(Math.min(p, 1 - dry), most));
}

/**
 * From when on a forecast's chances are six-hour figures: 36 hours after its run, which is always at 0, 3, 6 … UTC.
 * The run's time isn't in the answer, but its chances are: until then, neighbouring hours differ.
 */
function sixHourlyFrom({ fetchedAt, hourly: { time, precipProb } }: Chances): number {
  const made = fetchedAt / 1000;
  let from = made + 24 * HOUR;
  for (let i = 1; i < time.length; i++) {
    const [a, b] = [time[i - 1]!, time[i]!];
    if (a > from && a <= made + 36 * HOUR && sixHours(a) === sixHours(b) && precipProb[i - 1] !== precipProb[i]) from = a;
  }
  return Math.ceil(from / (3 * HOUR)) * 3 * HOUR;
}

/** The Open-Meteo sources whose US chances are the National Blend's: the best match, GFS and the Blend itself. */
const WITH_BLEND = new Set<string | null>([null, "gfs_seamless", "ncep_nbm_conus"]);
/** The same, as a forecast names them (lib/forecast-sources). */
const FROM_BLEND = new Set<string | undefined>([undefined, "auto", "gfs", "nbm", "own"]);

/** Whether this forecast's day chances were worked out here (`withDayChances`). */
export const worksOutDays = (f: Pick<Chances, "lat" | "lon" | "us" | "source">) => FROM_BLEND.has(f.source) && (f.us ?? in48(f.lat, f.lon) ?? true);

/** From which chance on a word or a figure is due in this forecast (`SOME_CHANCE`). */
export const someChance = (f: Pick<Chances, "lat" | "lon" | "us" | "source">): number => (worksOutDays(f) ? SOME_CHANCE : SOME_ELSEWHERE);

/**
 * The chance that it's wet at some time in these hours (indexes into `f.hourly`), by the same rule as today's, so
 * what the page says of tonight fits the day's figure. Elsewhere in the world, and from other sources: the largest.
 */
export function chanceIn(f: Forecast, hours: readonly number[]): number | null {
  const list = hours.map((i) => ({ time: f.hourly.time[i]!, chance: f.hourly.precipProb[i] ?? null }));
  if (worksOutDays(f)) return chanceOf(list, sixHourlyFrom(f), 0);
  const known = list.flatMap((h) => (h.chance == null ? [] : [h.chance]));
  return known.length ? Math.max(...known) : null;
}

/** The hours of day `k` still to come at `now` (ms): indexes into `f.hourly`, each for the hour that ends at its time. */
export function hoursOf(f: { hourly: Pick<Forecast["hourly"], "time">; daily: Pick<Forecast["daily"], "time"> }, k: number, now: number): number[] {
  const start = f.daily.time[k]!;
  const end = f.daily.time[k + 1] ?? start + 24 * HOUR;
  return f.hourly.time.flatMap((t, i) => (t > start && t <= end && t * 1000 > now ? [i] : []));
}

/** The hours of ice among these that are too few and unlikely to tell of. */
export function slightIce(f: { hourly: Pick<Forecast["hourly"], "code" | "precipProb"> }, hours: readonly number[]): number[] {
  const slight = hours.filter((i) => isIce(f.hourly.code[i] ?? 0) && (f.hourly.precipProb[i] ?? 100) < ICE_SAID);
  return slight.length > SLIGHT_HOURS ? [] : slight;
}

type OfDays = { hourly: Pick<Forecast["hourly"], "time" | "code" | "precipProb">; daily: Pick<Forecast["daily"], "time" | "code"> };
/** Whether any hour of day `k` has thunder or ice, also one that's over, and the one that ends as the day begins: its code can be in the day's. */
const hadDanger = (f: OfDays, k: number) => f.hourly.time.some((t, i) => t >= f.daily.time[k]! && t <= (f.daily.time[k + 1] ?? f.daily.time[k]! + 24 * HOUR) && danger(f.hourly.code[i] ?? 0));
/** Whether day `k` has thunder or ice of its own that none of its hours has: "thunderstorms possible". Not once every hour left of it is dry, by its weather and its chance. */
export function ownDanger(f: OfDays, k: number, now: number): boolean {
  const left = hoursOf(f, k, now);
  const dry = f.daily.time[k]! * 1000 <= now && left.length > 0 && left.every((i) => (f.hourly.code[i] ?? WET_CODE) < WET_CODE && (f.hourly.precipProb[i] ?? 0) < SOME_ELSEWHERE);
  return danger(f.daily.code[k] ?? 0) && !hadDanger(f, k) && !dry;
}

const todayOf = (f: Chances, now: number) => f.daily.time.reduce((k, t, i) => (t * 1000 <= now ? i : k), 0);

/**
 * How a dry day's sky is called: by the average cloud between sunrise and sunset, the way the National Weather Service
 * does. Open-Meteo has the most clouded hour's word for all of it: one gray hour made an overcast day. Where an amount
 * isn't known the day keeps its `own` word, and without one it has that hour's; so does a day with fog.
 */
function daySky(f: Chances, code: readonly (number | null)[], k: number, own?: number): number {
  const { cloud, isDay } = f.hourly;
  const dry = hoursOf(f, k, 0).filter((i) => (code[i] ?? WET_CODE) < WET_CODE);
  const most = moreCloud(dry.map((i) => code[i]!)) ?? 3;
  const light = dry.filter((i) => isDay?.[i]);
  const sum = (light.length ? light : dry).map((i) => cloud?.[i] ?? NaN).reduce((a, c, _, all) => a + c / all.length, 0);
  return isSky(most) && dry.length && sum >= 0 ? skyCode(sum) : (own ?? most);
}

/**
 * An hour or a day with a small chance (`someChance`) has the sky's icon and name: not "drizzle" beside "little chance of
 * rain", which come from different models. In the mix (lib/us-mix) it's the same. Ice and thunder keep their name, but not a
 * day whose thunder or ice is over, or has only a slight chance of ice. Every dry sky has the word its amount of cloud has
 * (./weather/sky), whatever source it's from.
 */
function skyWhereUnlikely<F extends Chances>(f: F, now: number, own: Forecast["codes"]): F {
  const { precipProb, cloud } = f.hourly;
  const some = someChance(f);
  const unlikely = (code: number | null, chance: number | null | undefined) => code != null && code >= WET_CODE && !danger(code) && chance != null && chance < some;
  const code: (number | null)[] = f.hourly.code.map((was, i) => {
    const over = cloud?.[i];
    if (!unlikely(was, precipProb[i])) return withSky(was, over);
    return over == null ? 2 : skyCode(over);
  });
  const today = todayOf(f, now);
  const days = f.daily.code.map((was, k) => {
    const left = hoursOf(f, k, now);
    const slight = slightIce(f, left);
    const over = k >= today && danger(was) && !ownDanger(f, k, now) && !left.some((i) => code[i] == null || (danger(code[i]!) && !slight.includes(i)));
    if (unlikely(over ? WET_CODE : was, f.daily.precipProbMax[k])) return daySky(f, code, k);
    return isSky(was) ? daySky(f, code, k, was) : was;
  });
  const { current } = f;
  return withDayCodes({ ...f, ...(current && { current: { ...current, code: withSky(current.code, current.cloud) } }), codes: own, hourly: { ...f.hourly, code }, daily: { ...f.daily, code: days } }, now, some);
}

/** Today's figure for the hours still to come at `now`, where it's the largest hour's: rain that's over isn't a chance any more. */
function restOfToday<F extends Chances>(f: F, now: number): F {
  const today = todayOf(f, now);
  const list = hoursOf(f, today, now).map((i) => f.hourly.precipProb[i]);
  if (!list.length || !list.every((x) => x != null)) return f;
  return { ...f, daily: { ...f.daily, precipProbMax: f.daily.precipProbMax.map((x, k) => (k === today && x != null ? Math.max(...list) : x)) } };
}

/**
 * The forecast with each day's chance of rain worked out from its hours, today's from those still to come at `now`:
 * a page that stays open, or shows a saved forecast, asks again as the hours pass. Elsewhere in the world, and with
 * models that have chances of their own, it stays the largest hour's, as Open-Meteo has it: nobody has measured those. `own`: the hours' codes, where unlikely ones have the sky's already (`Forecast.codes`).
 */
export function withDayChances<F extends Chances>(raw: F, model: string | null = null, now = raw.fetchedAt, codes = raw.codes ?? raw.hourly.code): F {
  const f = model === "ncep_nbm_conus" ? { ...raw, codes } : withoutWarmSnow({ ...raw, codes }, !model && (!raw.source || raw.source === "auto") && (raw.us ?? in48(raw.lat, raw.lon)) === true);
  const own = f.codes!;
  if (!WITH_BLEND.has(model) || !worksOutDays(f)) return skyWhereUnlikely(restOfToday(f, now), now, own);
  const sixHourly = sixHourlyFrom(f);
  const today = todayOf(f, now);
  const precipProbMax = [...f.daily.precipProbMax];
  const code = [...f.daily.code];
  for (let k = today; k < f.daily.time.length; k++) {
    const hours = hoursOf(f, k, now);
    const chance = chanceOf(hours.map((i) => ({ time: f.hourly.time[i]!, chance: f.hourly.precipProb[i] ?? null })), sixHourly, k - today);
    if (chance == null) continue;
    precipProbMax[k] = chance;
    // Rain that's over goes with its chance: no "heavy rain" beside "little chance of rain". A day's code is its severest hour's.
    const slight = slightIce(f, hours);
    const codes = hours.flatMap((i) => (slight.includes(i) ? [] : (f.hourly.code[i] ?? [])));
    if (k === today && chance < SOME_CHANCE && (code[k] ?? 0) >= WET_CODE && codes.length && hours.every((i) => f.hourly.code[i] != null)) code[k] = moreCloud(codes)!;
  }
  return skyWhereUnlikely({ ...f, daily: { ...f.daily, precipProbMax, code } }, now, own);
}

/** Whether today's chance of rain or tomorrow's is well above that of every hour of it: the page shows both, and says why. */
export function aboveItsHours(f: Forecast, now: number): boolean {
  const today = todayOf(f, now);
  return [today, today + 1].some((k) => {
    const chance = f.daily.precipProbMax[k] ?? 0;
    return chance >= SOME_CHANCE && chance >= 10 + Math.max(0, ...hoursOf(f, k, now).map((i) => f.hourly.precipProb[i] ?? 0));
  });
}
