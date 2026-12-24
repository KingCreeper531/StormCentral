/**
 * The snow a winter warning names for the place comes first: ours stands beside it only where the two agree.
 * The NWS writes the amounts in words, for the whole event and often by area or height:
 * "Total snow accumulations 1 to 4 inches in the valleys. 6 to 12 inches in the mountains."
 */
import type { Forecast } from "./api/open-meteo";
import type { WeatherAlert } from "./api/types";
import type { SnowRange } from "./snow";

/** Inches, over all the areas it names. `to` is endless for "6 inches or more". */
export interface NamedSnow {
  from: number;
  to: number;
}

const WORDS: Record<string, number> = { an: 1, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const WORD = Object.keys(WORDS).join("|");
const NUMBER = `(?:\\d+(?:\\.\\d+)?|\\.\\d+|${WORD})`;
/** What stands before it, the number or two, "or more", the unit, and what it's of. */
const AMOUNT = new RegExp(
  `(?:\\b(up to|less than|under|at least|more than|over|in excess of|exceeding|greater than) )?(?:\\b(around|near|about) )?(?<![\\w.])(${NUMBER})(?: ?(?:to|and|or|-) ?(${NUMBER}))?(\\+| or more| or greater)? ?(inch(?:es)?|feet|foot|ft)\\b( or more| or greater| or higher|\\+)?(?= ?(per hour|an hour|/ ?h|of (?:sleet|ice|rain|water|liquid)\\b)?)`,
  "g",
);
const LEAST = /at least|more than|over|excess|exceeding|greater/;
/** What isn't the event's own snow at most places: ice, sleet, rain, how fast it falls, waves, what fell before, and the odd spot that gets more. */
const OTHER = [
  /\bin addition to\b.*$/g,
  /\b(?:locally|locali[sz]ed|isolated)\b.*$/g,
  /\b\S+ (?:tenth|hundred?th)s? of an inch\b/g,
  /\b(?:ice|sleet) (?:accumulations?|amounts?|totals?)\b.*?(?=,|\band (?:(?:total|additional|storm total) )?(?:snow|ice|sleet)\b|$)/g,
  /\brain(?:fall)? (?:accumulations?|amounts?|totals?)\b.*?(?=,|\band (?:(?:total|additional) )?snow\b|$)/g,
  /\b(?:rates?|waves?|surf|surge|tides?|drifts?)\b.*?(?=,|$)/g,
];
/** From here on it's a height above the sea ("above 2000 feet"), not snow. */
const NO_SNOW = 100;

/** Halves and quarters as figures: "one and a half feet" is 1.5, "one-half inch" 0.5. */
function figures(text: string): string {
  const value = (v: string) => WORDS[v] ?? Number(v);
  return text
    .replace(new RegExp(`\\b(${WORD}|\\d+) (foot|inch) and (?:a|one)[- ]half\\b`, "g"), (_, n: string, unit: string) => `${value(n) + 0.5} ${unit}`)
    .replace(new RegExp(`\\b(${WORD}|\\d+)(?: and (?:a|one)[- ]half|[ -]1/2)\\b`, "g"), (_, n: string) => `${value(n) + 0.5}`)
    .replace(/\b(?:(?:a|one)[- ]half|half|1\/2)(?: of)?(?: an?)?(?= (?:inch|foot|to)\b)/g, "0.5")
    .replace(/\b(?:three[- ]quarters?|3\/4)(?: of)?(?: an?)?(?= (?:inch|foot|to)\b)/g, "0.75")
    .replace(/\b(?:(?:a|one)[- ]quarter|1\/4)(?: of)?(?: an?)?(?= (?:inch|foot|to)\b)/g, "0.25");
}

/** The snow an alert's text names; null when it names none (blowing snow, a replaced alert). */
export function namedSnow(description: string): NamedSnow | null {
  const what = [...description.matchAll(/\* WHAT\.\.\.([\s\S]*?)(?=\n\s*\n|\n\* |$)/g)].map((m) => m[1]!).join(". ");
  const text = figures((what || description).toLowerCase().replace(/\s+/g, " ")).replace(/\bsnow(?:fall)?(?: and |\/| or )sleet\b|\bsleet(?: and |\/| or )snow\b/g, "snow");
  const lows: number[] = [];
  const highs: number[] = [];
  for (const sentence of text.split(/(?<!\d)\.(?!\d)|(?<=\d)\.(?!\d)|(?<=\.)\./)) {
    // Without a "what" part, only a sentence about snow on the ground counts.
    if (!what && !/snow|accumulation/.test(sentence)) continue;
    const own = OTHER.reduce((s, x) => s.replace(x, " "), sentence);
    for (const [, bound = "", around, a, b, more, unit, moreAfter, not] of own.matchAll(AMOUNT)) {
      const feet = unit!.startsWith("f");
      const [low, high] = [a, b ?? a].map((v) => WORDS[v!] ?? Number(v)) as [number, number];
      if (not || high >= NO_SNOW) continue;
      const inches = (v: number) => (feet ? v * 12 : v);
      const endless = !!more || !!moreAfter || LEAST.test(bound);
      if (endless || b || (around && !bound)) lows.push(Math.floor(inches(low)));
      highs.push(endless ? Infinity : Math.ceil(inches(high)));
    }
  }
  if (!highs.length) return null;
  return { from: lows.length ? Math.min(...lows) : 0, to: Math.max(...highs) };
}

const WINTER = /snow|winter|blizzard|ice storm/i;
const CM = 2.54;

/** Our days without those an alert covers and says otherwise about: together they have to be within what it names. Those that are say so (`named`). */
export function besideWarnings(ranges: readonly SnowRange[], alerts: readonly Pick<WeatherAlert, "event" | "description" | "onset" | "effective" | "ends" | "expires">[], f: Forecast): SnowRange[] {
  return alerts.reduce<SnowRange[]>(
    (left, a) => {
      const named = WINTER.test(a.event) ? namedSnow(a.description) : null;
      if (!named) return left;
      const begins = Date.parse(a.onset ?? a.effective) / 1000;
      const ends = Date.parse(a.ends ?? a.expires) / 1000;
      const covered = left.filter(({ day }) => {
        const start = f.daily.time[day]!;
        return start < ends && (f.daily.time[day + 1] ?? start + 86_400) > begins;
      });
      const inches = Math.round(covered.reduce((sum, r) => sum + r.amount, 0) / CM);
      const fits = inches >= named.from && inches <= named.to;
      return left.flatMap((r) => (!covered.includes(r) ? [r] : fits ? [{ ...r, named: true }] : []));
    },
    [...ranges],
  );
}
