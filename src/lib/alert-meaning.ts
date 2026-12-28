/**
 * Which is worse, a watch, a warning or an advisory? The names don't say it to those who don't know the system already,
 * so the lists add a few words of ours under them, by the event's own kind: "Flooding is possible" for a watch,
 * "Flooding now or soon" for a warning; a river's flood with how bad it gets (lib/rivers). The official name and its time stay as they are.
 */
import type { WeatherAlert } from "./api/types";
import { startsAt } from "./alert-when";
import { floodMeaning, statementMeaning } from "./flood-part";
import type { Translator } from "./i18n/core";

/**
 * What each is about, by the first that fits its name; null where a few words would mislead. Went through every name in
 * HAZARD_COLORS: those without a match say nothing. The words are keys for `t`; all of them are singular.
 */
const HAZARDS: readonly [RegExp, string | null][] = [
  [/^(tsunami|avalanche) advisory/i, null],
  [/tornado/i, "a tornado"],
  [/special marine/i, "sudden strong wind on the water"],
  [/small craft|hazardous seas/i, "rough water"],
  [/brisk wind|lake wind/i, "strong wind on the water"],
  [/thunderstorm/i, "a severe thunderstorm"],
  [/flash flood/i, "sudden flooding"],
  [/storm surge/i, "flooding from the sea"],
  [/(coastal|lakeshore) flood/i, "flooding along the shore"],
  [/flood/i, "flooding"],
  [/hurricane force|gale|^storm (warning|watch)$/i, "very strong wind on the water"],
  [/typhoon/i, "a typhoon"],
  [/hurricane/i, "a hurricane"],
  [/tropical storm/i, "a tropical storm"],
  [/snow squall/i, "a sudden burst of heavy snow"],
  [/blizzard/i, "blinding snow with strong wind"],
  [/freezing spray/i, "ice on boats"],
  [/fog/i, "dense fog"],
  [/ice storm|freezing (rain|drizzle)/i, "thick ice"],
  [/winter storm|lake effect snow/i, "heavy snow or ice"],
  [/winter weather/i, "snow or ice"],
  [/cold|wind chill/i, "dangerous cold"],
  [/freeze/i, "a freeze"],
  [/frost/i, "frost"],
  [/heat/i, "dangerous heat"],
  [/dust/i, "blowing dust"],
  [/extreme wind/i, "destructive wind"],
  [/wind/i, "strong wind"],
  [/avalanche/i, "an avalanche"],
  [/tsunami/i, "a tsunami"],
  [/smoke/i, "dense smoke"],
  [/surf/i, "dangerous surf"],
];

/** Warned of a day and a half ahead, and still warned of once it's there; and what a warning only says is likely. */
const AHEAD = /^(hurricane|typhoon|tropical storm|storm surge|avalanche) warning/i;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Flooding is possible"; of a Special Weather Statement its own headline. Null for other statements, outlooks, other countries' warnings (named by other rules; Canada's come with theirs, by its colors) and names that don't say what they're about. */
export function alertMeaning(a: Pick<WeatherAlert, "event" | "onset" | "source" | "advice"> & Partial<Pick<WeatherAlert, "description" | "sent" | "headline" | "areaDesc">>, now: number, t: Translator): string | null {
  if (a.advice?.meaning) return t(a.advice.meaning);
  if (a.source === "eccc" || a.source === "dwd" || a.source === "spotter") return null;
  const flood = floodMeaning(a, now, t);
  if (flood) return flood;
  if (/^special weather statement$/i.test(a.event)) return statementMeaning(a, t);
  const kind = /(warning|watch|advisory)$/i.exec(a.event)?.[1]!.toLowerCase();
  if (!kind) return null;
  const later = startsAt(a, now) != null;
  // The weather for it, not a fire that's coming.
  if (/red flag/i.test(a.event)) return later ? t("Fires would spread fast at that time") : t("Fires would spread fast now or soon");
  if (/fire weather/i.test(a.event)) return t("Fires could spread fast at that time");
  const hazard = HAZARDS.find(([re]) => re.test(a.event))?.[1];
  if (!hazard) return null;
  const what = t(hazard);
  if (kind === "watch") return capital(t("{what} is possible", { what }));
  if (kind === "advisory") return capital(t("{what}, less serious than a warning", { what }));
  if (later) return capital(t("{what} is expected", { what }));
  return capital(AHEAD.test(a.event) ? t("{what} is here or expected", { what }) : t("{what} now or soon", { what }));
}
