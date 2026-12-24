/**
 * Which is worse, a watch, a warning or an advisory? The names don't say it to those who don't know the system already,
 * so the lists add a few words of ours under them, by the event's own kind: "Flooding is possible" for a watch,
 * "Flooding now or soon" for a warning. The official name and its time stay as they are.
 */
import type { WeatherAlert } from "./api/types";
import { startsAt } from "./alert-when";
import type { Translator } from "./i18n/core";

/** What each is about, by the first that fits its name. The words are keys for `t`; all of them are singular. */
const HAZARDS: readonly [RegExp, string][] = [
  [/tornado/i, "a tornado"],
  [/marine|small craft|hazardous seas|brisk wind|lake wind/i, "dangerous wind or waves on the water"],
  [/thunderstorm/i, "a severe thunderstorm"],
  [/flash flood/i, "sudden flooding"],
  [/storm surge/i, "flooding from the sea"],
  [/(coastal|lakeshore) flood/i, "flooding along the shore"],
  [/flood/i, "flooding"],
  [/hurricane force|gale|^storm (warning|watch)$/i, "very strong wind at sea"],
  [/hurricane|typhoon/i, "a hurricane"],
  [/tropical storm/i, "a tropical storm"],
  [/snow squall/i, "a sudden burst of heavy snow"],
  [/blizzard/i, "heavy snow with strong wind"],
  [/ice storm|freezing rain/i, "thick ice"],
  [/winter storm|lake effect snow/i, "heavy snow or ice"],
  [/winter weather/i, "snow or ice"],
  [/cold|wind chill/i, "dangerous cold"],
  [/freez|frost/i, "frost"],
  [/heat/i, "dangerous heat"],
  [/dust|blowing sand/i, "blowing dust"],
  [/extreme wind/i, "destructive wind"],
  [/wind/i, "strong wind"],
  [/red flag|fire weather/i, "fire that spreads fast"],
  [/avalanche/i, "an avalanche"],
  [/tsunami/i, "a tsunami"],
  [/fog/i, "dense fog"],
  [/smoke/i, "dense smoke"],
  [/surf|rip current|beach/i, "dangerous surf"],
];

/** "Flooding is possible"; null for statements, outlooks and names that don't say what they're about. */
export function alertMeaning(a: Pick<WeatherAlert, "event" | "onset">, now: number, t: Translator): string | null {
  const kind = /\b(warning|watch|advisory)\b/i.exec(a.event)?.[1]!.toLowerCase();
  const hazard = kind && HAZARDS.find(([re]) => re.test(a.event))?.[1];
  if (!hazard) return null;
  const what = t(hazard);
  const text =
    kind === "watch"
      ? t("{what} is possible", { what })
      : kind === "advisory"
        ? t("{what}, less serious than a warning", { what })
        : // Hurricanes are warned of a day and a half ahead.
          startsAt(a, now) != null || /hurricane|typhoon|tropical|surge/i.test(a.event)
          ? t("{what} is expected", { what })
          : t("{what} now or soon", { what });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
