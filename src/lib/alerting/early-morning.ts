import type { Forecast } from "../api/forecast-shape";
import { chanceIn, ICE_SAID, isIce, isStorm, someChance } from "../day-chance";
import { zoneInUS } from "../us-clocks";
import { clockInZone } from "../us-hours";
import { dayKeyAt } from "./format";

/** The page's first sentence looks as far (lib/weather/sentences): up to this hour of the place's clock. */
const MORNING = 9;
/** From noon on a briefing names the night's dangers that have a likely hour, from 5 PM also rain and snow, from 6 PM what's only possible. */
const [NOON, EVENING, NIGHT] = [12, 17, 18];
/** As likely as not, %. */
const LIKELY = 50;
/** So many hours on, a danger comes again; and the hour "tonight" ends at. */
const [PAUSE, NIGHT_ENDS] = [2, 6];
const GRAVE = ["freezing rain", "heavy snow", "thunderstorms"] as const;
/** What begins between midnight and 9 AM: from which hour of the clock, how likely all of it is, and whether that hour is likely by itself. */
export interface Early {
  what: (typeof GRAVE)[number] | "rain or snow" | "snow" | "rain";
  hour: number;
  p: number;
  sure?: true;
}
const isGrave = (what: string) => (GRAVE as readonly string[]).includes(what);
const kindOf = (code: number): Early["what"] | null =>
  isIce(code) ? "freezing rain" : code === 75 || code === 86 ? "heavy snow" : isStorm(code) ? "thunderstorms" : code === 68 || code === 69 ? "rain or snow" : (code >= 71 && code <= 77) || code === 85 ? "snow" : code >= 51 ? "rain" : null;

/**
 * What begins on this day of the place ("2026-12-31") before 9 AM, in the order of the hours: each of ice, heavy snow and
 * thunder, and the first of plain rain or snow. Not what goes on since before midnight. By the place's own clock, also in
 * the night it's changed. Android has it from the stored forecast (lib/stored-forecast), worked out here alone.
 */
export function earlyOf(f: Forecast, date: string): Early[] {
  const zone = f.us ? zoneInUS(f) : undefined;
  const { time, code, precipProb } = f.hourly;
  // An hour's rain stands at its end.
  const all = time.slice(0, -1).map((at, i) => {
    const off = zone ? clockInZone(zone, at * 1000).off : f.utcOffsetSeconds;
    return { i: i + 1, date: dayKeyAt(at * 1000, off), hour: Math.floor((((at + off) % 86_400) + 86_400) % 86_400 / 3600), what: kindOf(code[i + 1] ?? 0), p: precipProb[i + 1] ?? 100 };
  });
  const start = all.findIndex((h) => h.date === date);
  if (start < 0) return [];
  const list = all.slice(start).filter((h) => h.date === date && h.hour < MORNING);
  /** Without the spell that goes on from before midnight: an hour's lower chance is no end of it (`PAUSE` in lib/weather/sentences). */
  const fresh = (is: (h: (typeof all)[number]) => boolean) => {
    const last = all[start - 1];
    let on = last && is(last) && last.p >= LIKELY ? last.i : -PAUSE;
    return list.filter((h) => is(h) && !(h.i - on <= PAUSE && (on = h.i)));
  };
  /** Its first likely hour; without one what may come by 6 AM, as far as the page's sentence tells of chances. */
  const first = (hours: typeof all, what: (h: (typeof all)[number]) => Early["what"]): (Early & { i: number }) | [] => {
    const sure = hours.find((h) => h.p >= LIKELY);
    const some = sure ? hours : hours.filter((h) => h.hour < NIGHT_ENDS);
    const h = sure ?? some[0];
    // The sentence calls heavy snow that isn't likely snow alone.
    return h && (sure || what(h) !== "heavy snow") ? { what: what(h), hour: h.hour, p: Math.round(chanceIn(f, some.map((x) => x.i)) ?? 100), ...(sure && { sure: true as const }), i: h.i } : [];
  };
  const plain = fresh((h) => !!h.what && !isGrave(h.what) && h.p >= someChance(f));
  /** All of its spell: snow that turns to rain is "rain or snow". */
  const kind = (h: (typeof all)[number]): Early["what"] => {
    const spell = plain.slice(plain.indexOf(h)).filter((x, k) => x.i === h.i + k);
    return spell.every((x) => x.what === h.what) ? h.what! : "rain or snow";
  };
  return [...GRAVE.flatMap((what) => first(what === "heavy snow" ? fresh((h) => h.what === what) : list.filter((h) => h.what === what && h.p >= ICE_SAID), () => what)), first(plain, kind)]
    .flat()
    .sort((a, b) => a.i - b.i)
    .map(({ what, hour, p, sure }) => ({ what, hour, p, ...(sure && { sure }) }));
}

/**
 * Of these what a briefing at this hour names (BriefingText.early on Android, held to it by early-morning.json): the
 * dangers, which stand first in it, and rain or snow that begins before them, which stands last. By the first sentence's
 * limits. `said`: today's own words. A danger they name isn't named again.
 */
export function earlyNamed(list: readonly Early[], hour: number, said: string, word: (what: Early["what"]) => string): { grave: Early[]; plain?: Early } {
  const grave = hour < NOON ? [] : list.filter((x) => isGrave(x.what) && (x.sure || hour >= NIGHT) && !one(said).includes(one(word(x.what))));
  const plain = hour < EVENING ? -1 : list.findIndex((x) => !isGrave(x.what) && x.sure);
  return { grave, plain: plain >= 0 && (!grave.length || plain < list.indexOf(grave[0]!)) ? list[plain] : undefined };
}

/** The day's word is "Thunderstorm", the night's "thunderstorms". */
const one = (text: string) => text.toLowerCase().replace(/s\b/g, "");

/** Before 6 PM the hour has its day: "from 1 AM Wednesday". */
export const withDay = (hour: number) => hour < NIGHT;
