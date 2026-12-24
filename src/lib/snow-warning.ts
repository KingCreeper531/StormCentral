/**
 * The snow a winter warning names for the place comes first: ours stands beside it only where the two agree.
 * The NWS writes the amounts in words, for the whole event and often by area or height:
 * "Total snow accumulations 1 to 4 inches in the valleys. 6 to 12 inches in the mountains."
 */
import type { Forecast } from "./api/open-meteo";
import type { WeatherAlert } from "./api/types";
import type { SnowRange } from "./snow";

/** Inches, over all the areas it names. */
export interface NamedSnow {
  from: number;
  to: number;
}

const WORDS: Record<string, number> = { an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUMBER = `(?:\\d+(?:\\.\\d+)?|${Object.keys(WORDS).join("|")})`;
const AMOUNT = new RegExp(`(around |near |about )?\\b(${NUMBER})(?: ?(?:to|and|-) ?(${NUMBER}))? ?(inch(?:es)?|feet|foot|ft)\\b`, "g");
/** What isn't the event's own snow at most places: ice, waves, what fell before, and the odd spot that gets more. */
const OTHER = [/\bice accumulations?\b.*?(?=,|\band (?:total |additional )?snow\b|$)/g, /\b(?:waves?|surf|surge|tides?|rain|rainfall|drifts?|sleet)\b.*$/g, /\bin addition to\b.*$/g, /\b(?:locally|locali[sz]ed|isolated)\b.*$/g, /\bhundred?ths? of an inch\b/g];
/** From here on it's a height above the sea ("above 2000 feet"), not snow. */
const NO_SNOW = 100;

/** The snow an alert's text names; null when it names none (blowing snow, a replaced alert). */
export function namedSnow(description: string): NamedSnow | null {
  const what = [...description.matchAll(/\* WHAT\.\.\.([\s\S]*?)(?=\n\s*\n|\n\* |$)/g)].map((m) => m[1]!).join(". ");
  const text = (what || description).toLowerCase().replace(/\s+/g, " ");
  const ranges: NamedSnow[] = [];
  const most: number[] = [];
  for (const sentence of text.split(/(?<!\d)\.|\.(?!\d)/)) {
    // Without a "what" part, only a sentence about snow on the ground counts.
    if (!what && !/snow|accumulation/.test(sentence)) continue;
    const own = OTHER.reduce((s, x) => s.replace(x, " "), sentence);
    for (const [, around, a, b, unit] of own.matchAll(AMOUNT)) {
      const [low, high] = [a, b ?? a].map((v) => (WORDS[v!] ?? Number(v)) * (unit!.startsWith("f") ? 12 : 1)) as [number, number];
      if (high >= NO_SNOW * (unit!.startsWith("f") ? 12 : 1)) continue;
      if (b || around) ranges.push({ from: low, to: high });
      else most.push(high);
    }
  }
  if (!ranges.length && !most.length) return null;
  return { from: ranges.length ? Math.min(...ranges.map((r) => r.from)) : 0, to: Math.max(...ranges.map((r) => r.to), ...most) };
}

const WINTER = /snow|winter|blizzard|ice storm/i;
const CM = 2.54;

/** Our days without those an alert covers and says otherwise about: together they have to be within what it names. */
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
      return inches >= named.from && inches <= named.to ? left : left.filter((r) => !covered.includes(r));
    },
    [...ranges],
  );
}
