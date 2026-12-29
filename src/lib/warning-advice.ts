/**
 * What a warning asks people to do: whether it's one to act on right away and
 * how loudly (red or orange), the action in a few words, the short
 * instruction, and the "What to do" steps.
 *
 * The words come from the warning's own instruction field when it has usable
 * ones, credited to the agency that issued it. Otherwise from the reviewed
 * advice below, which is ours: `credit` is null, and the screen must not put
 * an agency's name on it. Each entry says which weather.gov page it was taken
 * from; change the words only together with the page (read December 2026).
 */
import { isOrder, isUnknownDanger } from "./alerts";
import { DO_SO, newestTells } from "./hurricane-says";
import type { WeatherAlert } from "./api/types";
import type { Translator } from "./i18n/core";
import { categoryOf, dangerRank, isTornadoNow, warningKind, type Named, type WarningKind } from "./warning-kind";

export { dangerRank, isStormWatch, isTornadoNow, warningKind, type WarningKind } from "./warning-kind";

export type SlabLevel = "red" | "orange";

/** Where someone is or what they're doing, for the steps. */
type Situation = "building" | "outside" | "unsheltered" | "windows" | "road" | "driving" | "ground" | "trapped" | "indoors" | "water" | "leave" | "stay" | "any";

export interface AdviceStep {
  id: Situation;
  /** English text, also the translation key. */
  title: string;
  text: string;
  /** Instead of `text` while a flash flood or storm surge warning covers the place too: nobody is sent to a basement then, nor to the lowest level where the sea comes in. In Hurricane Ian it was 12 to 18 feet, and the weather service said to go up. */
  flooding?: string;
}

export interface Advice {
  /** The slab's headline: what to do, in a few words. */
  action: string;
  /** One or two sentences, for when the warning has no instruction of its own. */
  short: string;
  steps: readonly AdviceStep[];
  /** In place of `short`: the warning's own sentence, where its agency has no field for it (lib/canada-advice `canadaTells`). */
  own?: string;
}

// https://www.weather.gov/safety/flood-watch-warning and https://www.weather.gov/safety/flood-during
const FLOOD_STEPS: readonly AdviceStep[] = [
  { id: "ground", title: "Where water can reach you", text: "Move to high ground right away. If officials tell you to leave, leave right away." },
  { id: "road", title: "On foot or driving", text: "Never walk or drive through flood water, and never drive around barricades. About 12 inches of water can float a car." },
  { id: "indoors", title: "Indoors", text: "Stay out of a basement or any room where water covers the outlets or cords are under water." },
  { id: "trapped", title: "If water traps you", text: "Go to the highest point you can and call 911 or your local emergency number." },
];

/** Reviewed advice per kind of warning, in English (keys for `t`). */
export const ADVICE: Readonly<Record<WarningKind, Advice>> = {
  // https://www.weather.gov/safety/tornado-ww and https://www.weather.gov/safety/tornado-during
  tornado: {
    action: "Take cover now",
    short: "Go to a basement or an inside room on the lowest floor of a sturdy building. Stay away from windows.",
    steps: [
      { id: "building", title: "In a building", text: "Go to a basement, a safe room or an inside room on the lowest floor." },
      { id: "outside", title: "In a mobile home, a vehicle or outdoors", text: "Go to the closest sturdy shelter and protect yourself from flying debris. Mobile homes, sheds, tents and vehicles are not safe." },
      { id: "unsheltered", title: "Only if you can't get to a shelter", text: "Get down in your car and cover your head, or leave the car for low ground such as a ditch." },
      { id: "windows", title: "Stay away from windows", text: "Large open rooms such as cafeterias, gyms and auditoriums are not safe either." },
    ],
  },
  // https://www.weather.gov/safety/hurricane-ww (Extreme Wind Warning) and https://www.weather.gov/safety/hurricane-action
  wind: {
    action: "Take cover now",
    short: "Take shelter right away in the inside part of a well-built building. Stay away from windows.",
    steps: [
      { id: "building", title: "In a building", text: "Take shelter in a small inside room, closet or hallway on the lowest level. Put as many walls as you can between you and the outside.", flooding: "Take shelter in a small inside room, closet or hallway on the lowest floor that stays dry. If water comes in, go up to a higher floor, but not into a closed attic: rising water can trap you there." },
      { id: "windows", title: "Stay away from windows", text: "Keep away from skylights and glass doors too." },
    ],
  },
  // https://www.weather.gov/safety/thunderstorm-ww, https://www.weather.gov/safety/thunderstorm-during and https://www.weather.gov/safety/wind-during
  thunderstorm: {
    action: "Move indoors now",
    short: "Go inside a sturdy building and stay away from windows.",
    steps: [
      { id: "building", title: "In a building", text: "Go to an inside room or a basement, away from windows. Large open rooms such as gyms are not safe.", flooding: "Go to an inside room, away from windows. Large open rooms such as gyms are not safe." },
      { id: "outside", title: "In a mobile home or outdoors", text: "Go to a sturdy building right away. High winds can blow a mobile home over, sheds are not safe, and sheltering under a tree can be deadly." },
      { id: "driving", title: "In a vehicle", text: "Drive to a sturdy building if there is time. A vehicle is safer than being outdoors." },
    ],
  },
  // https://www.weather.gov/safety/flood-watch-warning and https://www.weather.gov/safety/flood-during
  flashFlood: {
    action: "Move to higher ground now",
    short: "If you are where water can collect, move to high ground right away. Never walk or drive through flood water.",
    steps: FLOOD_STEPS,
  },
  // The same pages: river and coastal flood warnings, which can run for days.
  flood: {
    action: "Stay out of flood water",
    short: "If you are where water can collect, move to high ground right away. Never walk or drive through flood water.",
    steps: FLOOD_STEPS,
  },
  // https://www.weather.gov/safety/winter-snow-squall
  squall: {
    action: "Stay off the roads now",
    short: "Wait to drive until the squall has passed. No place on a highway is safe during a snow squall.",
    steps: [
      { id: "road", title: "Before you drive", text: "Wait until the squall has passed. No place on a highway is safe during a snow squall." },
      { id: "driving", title: "If you're already driving", text: "Slow down, turn on your headlights and hazard lights, and leave plenty of distance. Don't slam on the brakes." },
    ],
  },
  // https://www.weather.gov/safety/wind-dust-storm and https://www.weather.gov/safety/wind-during
  dust: {
    action: "Stay off the roads now",
    short: "Don't drive into the dust. If it catches you, pull far off the pavement, stop, turn off your lights and take your foot off the brake.",
    steps: [
      { id: "road", title: "Before you drive", text: "Don't enter the dust storm if you can avoid it." },
      { id: "driving", title: "If dust catches you driving", text: "Pull off the pavement as far as you can, stop, turn off your lights, set the parking brake and take your foot off the brake pedal. Never stop where traffic drives." },
      { id: "unsheltered", title: "If you can't pull off the road", text: "Drive at a speed that fits what you can see, with your lights on, and sound the horn now and then." },
      { id: "indoors", title: "Indoors", text: "Close all windows and turn off the air conditioning." },
    ],
  },
  // https://www.weather.gov/safety/safeboating-ww; "safe harbor" and life jackets as in the NWS's own Special Marine Warning text (api.weather.gov)
  marine: {
    action: "Move to safe harbor now",
    short: "Protect yourself and your boat right away. Make for safe harbor, and make sure everyone on board wears a life jacket.",
    steps: [{ id: "water", title: "On the water", text: "Protect yourself and your boat right away. Make for safe harbor, and make sure everyone on board wears a life jacket." }],
  },
  // https://www.weather.gov/safety/tsunami-during
  tsunami: {
    action: "Get away from the shore now",
    short: "Stay out of the water and away from beaches and waterways. If officials tell you to leave, go quickly to high ground or inland.",
    steps: [
      { id: "water", title: "Near the shore", text: "Stay out of the water and away from beaches and waterways." },
      { id: "leave", title: "If officials tell you to leave", text: "Go quickly to a safe place outside the evacuation zone. If you have none, go as high or as far inland as you can." },
      { id: "stay", title: "Afterwards", text: "Stay out until officials say it is safe. The first wave may not be the last or the largest." },
    ],
  },
  // https://www.weather.gov/safety/hurricane-ww and https://www.weather.gov/safety/hurricane-action
  hurricane: {
    action: "Leave now if you are told to",
    short: "Follow instructions from local officials, and leave right away if you are ordered to.",
    steps: [
      { id: "leave", title: "If officials tell you to leave", text: "Leave right away." },
      { id: "building", title: "If you stay", text: "During the storm, take shelter in a small inside room, closet or hallway on the lowest level. Put as many walls as you can between you and the outside.", flooding: "During the storm, take shelter in a small inside room, closet or hallway on the lowest floor that stays dry. If water comes in, go up to a higher floor, but not into a closed attic: rising water can trap you there." },
      { id: "windows", title: "Stay away from windows", text: "Keep away from skylights and glass doors too." },
    ],
  },
  // https://www.weather.gov/safety/hurricane-ww (Storm Surge Warning). No "lowest level" here: that is where the water comes in.
  surge: {
    action: "Leave now if you are told to",
    short: "Check for evacuation orders from local officials, and leave right away if you are ordered to.",
    steps: [{ id: "leave", title: "Near the coast", text: "Check for evacuation orders from local officials, and leave right away if you are ordered to." }],
  },
  // Civil orders the NWS relays (evacuation, shelter in place, hazardous materials):
  // "always follow instructions from local officials", https://www.weather.gov/safety/tsunami-during
  official: {
    action: "Follow local officials now",
    short: "Read the full warning and follow instructions from local officials.",
    steps: [{ id: "any", title: "Wherever you are", text: "Read the full warning and follow instructions from local officials." }],
  },
  // "Stay informed and be ready to take action", https://www.weather.gov/safety/wind-ww (Severe Thunderstorm Watch)
  watch: {
    action: "Be ready to act",
    short: "Stay informed and be ready to act if a warning is issued.",
    steps: [{ id: "any", title: "Wherever you are", text: "Stay informed and be ready to act if a warning is issued." }],
  },
  // Everything without reviewed advice of its own. "Follow instructions issued by local officials", https://www.weather.gov/safety/hurricane-action
  other: {
    action: "Read the full text",
    short: "Read the full text and follow instructions from local officials.",
    steps: [{ id: "any", title: "Wherever you are", text: "Read the full text and follow instructions from local officials." }],
  },
};

/**
 * For a tornado warning and a flash flood warning at the same place, where
 * "go to a basement" and "move to higher ground" contradict each other. No
 * official text for both at once was found, so the joining is ours. Its parts:
 * an inside room on the lowest floor (https://www.weather.gov/safety/tornado-ww),
 * out of basements and flood water, and to the highest point when trapped
 * (https://www.weather.gov/safety/flood-during), and up when the water rises
 * but not into a closed attic (FEMA, Shelter-in-Place for Hurricane, 2021:
 * https://www.fema.gov/sites/default/files/documents/fema_shelter-in-place_guidance-hurricane.pdf).
 * No ditch here, which the tornado advice has: it can fill with water.
 */
export const BOTH_ADVICE = {
  /** Under "Take cover now". */
  tornadoLeads: "Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.",
  /** Under "Move to higher ground now". */
  floodLeads: "Go to the lowest floor that stays dry, and shelter in an inside room away from windows.",
  /** The same for the low bar, on one line of a phone. The row under it names the other warning; the rest is in "What to do". Also in notifications: on Android `WarningText.also`. */
  tornadoShort: "Lowest floor that stays dry, away from windows.",
  floodShort: "Shelter on the lowest floor that stays dry.",
  steps: [
    { id: "building", title: "In a building", text: "Go to an inside room without windows, on the lowest floor that stays dry. Stay out of a basement that can flood." },
    { id: "ground", title: "If water comes in", text: "Go up to a higher floor and stay away from windows. Don't climb into a closed attic: rising water can trap you there." },
    { id: "outside", title: "In a mobile home, a vehicle or outdoors", text: "Go to the closest sturdy building that isn't in a low spot. Never walk or drive through flood water." },
    { id: "unsheltered", title: "Only if you can't get to a shelter", text: "Get down in your car and cover your head, but not where water is rising. Stay out of ditches and other low ground: they can flood." },
    { id: "trapped", title: "If water traps you", text: "Go to the highest point you can and call 911 or your local emergency number." },
  ] satisfies readonly AdviceStep[],
};

/** Under a tornado warning's own line, which speaks to people in buildings: the same as the step "outside" in a few words, and beside a flash flood warning. */
const OUTSIDE = "In a mobile home or outdoors: go to the closest sturdy building.";
const OUTSIDE_FLOOD = "In a mobile home or outdoors: go to the closest sturdy building that isn't in a low spot.";

const isEmergency = (a: Pick<WeatherAlert, "tags">) => a.tags.some((tag) => / EMERGENCY$/.test(tag));

/** Agencies other than the ones that issue warnings for places: outlooks, watch boxes and the unofficial spotter network never lead the page. */
const NOT_A_WARNING_OFFICE = new Set<WeatherAlert["source"]>(["spc", "wpc", "spotter"]);

/** The warnings under which people take cover: with one in effect for the place, nothing speaks of it as still to come. */
export const toCover = (a: Parameters<typeof warningKind>[0]): boolean => ["tornado", "wind"].includes(warningKind(a));

/** An order to leave, or a dam or levee that fails, in a warning's words. In full: lib/water-marks/dams, which no page starts with. */
const MOVES = /\bevacuat|\b(dam|levee)s?\b[^.]{0,40}\b(fail|br(each|eak|oke)|burst|overtop)|\b(fail|breach|collaps)[^.]{0,40}\b(dam|levee)\b/i;
/** Whether one of the place's warnings tells people to move or leave: nothing beside it may say to stay indoors. */
export const tellsToMove = (alerts: readonly WeatherAlert[]): boolean =>
  alerts.some((a) => {
    const kind = warningKind(a);
    if (kind === "hurricane") return newestTells(a, alerts) === 1;
    return /^(flashFlood|surge|tsunami)$/.test(kind) || (/^(flood|official|other)$/.test(kind) && categoryOf(a) === "warning" && !/^Shelter/.test(a.event) && MOVES.test(`${a.event} ${a.description} ${a.instruction}`));
  });

/**
 * How a warning is shown: red ("take cover now": tornado and extreme wind
 * warnings, emergencies, "particularly dangerous situations" and destructive
 * storms), orange (every other warning to act on right away), or null for a
 * plain row (watches, advisories, statements and warnings that run for days,
 * long flood warnings among them).
 */
export function slabLevel(a: Named & Pick<WeatherAlert, "source" | "severity">): SlabLevel | null {
  if (a.advice) return a.advice.level;
  if (NOT_A_WARNING_OFFICE.has(a.source)) return null;
  const category = categoryOf(a);
  // A tornado watch can be a "particularly dangerous situation" too, and is still a watch.
  if (category === "watch" || category === "advisory" || category === "discussion") return null;
  if (isEmergency(a)) return "red";
  if (category !== "warning") return null;
  if ((a.source ?? "nws") === "nws" && isUnknownDanger(a.event)) return /emergency/i.test(a.event) ? "red" : "orange";
  const kind = warningKind(a);
  if (kind === "tornado" || kind === "wind" || a.tags.includes("PDS") || a.tags.includes("DESTRUCTIVE")) return "red";
  if (kind === "other" || kind === "flood") return null;
  // Germany warns of ordinary thunderstorms too, and Canada's snow squall warnings run for a day or more.
  if (a.source === "dwd" && kind === "thunderstorm") return a.severity === "Severe" || a.severity === "Extreme" ? "orange" : null;
  if (a.source === "eccc" && kind === "squall") return null;
  return "orange";
}

const LEVEL_ORDER = { red: 2, orange: 1 } as const;
type Leveled = Parameters<typeof slabLevel>[0];
/** 3 a tornado that is there, 2 red, 1 orange, 0 the rest. */
export const levelRank = (a: Leveled): number => {
  const level = slabLevel(a);
  if (level && isTornadoNow(a)) return 3;
  return level ? LEVEL_ORDER[level] : 0;
};
/**
 * How urgent a warning is, as one number (no rank comes near a thousand): red or orange first, then the rank. The page's
 * head goes by it, and so does all that names one of several or has to begin with one: the widget, notifications, our
 * server's messages, the line for one's own town and the desktop's tray. By the rank alone a tornado watch stood above an
 * order to leave. In Android: `WidgetWarning.urgency`.
 *
 * Three stand elsewhere than their color says. A warning that runs for days and is red only by its words (a red flag
 * warning, "a particularly dangerous situation") comes after all that asks to act now, an order to leave among them, and
 * before what leads nothing. A tsunami warning is as urgent as a red one. And a civil emergency message, which says
 * nothing of what to do, comes before the advisories.
 */
export const urgency = (a: Leveled & { rank: number }): number => {
  const level = levelRank(a);
  const over = (a as { order?: { over?: number } }).order?.over;
  if (over) return 1_000 + over;
  if (!level) return /^(Civil Em|Local A)/.test(a.event) ? Math.max(a.rank, 35) : a.rank;
  return (a.advice ? level : warningKind(a) === "tsunami" ? 2 : onlyInWords(a) ? 0.5 : level) * 1_000 + a.rank;
};
const onlyInWords = (a: Leveled): boolean => a.tags.includes("PDS") && /^(other|flood)$/.test(warningKind(a)) && !isEmergency(a) && !isUnknownDanger(a.event) && !isOrder(a.event);

/** Warnings of rain or snow that lead no page (a hurricane's and a flash flood's do: `slabLevel`). In Android: `WarningRules.noDry`. */
const WET_WARNING = /(winter storm|ice storm|tropical storm|snowstorm|blizzard|squall|snow|snowfall|rain|rainfall) warning$/i;
/** Until when a warning's beginning counts for the day at hand: to the end of the place's day, and for 18 hours at least. `offset`: seconds its clocks are ahead of UTC. */
export const dayAhead = (now: number, offset: number): number => now + Math.max(648e5, 864e5 - ((now + offset * 1000) % 864e5));
/** Whether it warns of rain or snow that begins by then: a forecast without any may have missed it, and nothing promises dry weather. */
export const warnsOfWet = (a: Pick<WeatherAlert, "event"> & Partial<Pick<WeatherAlert, "onset">>, by: number): boolean => WET_WARNING.test(a.event) && !(Date.parse(a.onset!) > by);

/** With the alerts that are out for the place: a hurricane's advice goes by the newest bulletin, and in the core's wind nobody leaves. */
type Hurricane = Named & Partial<Pick<WeatherAlert, "description" | "sent">>;
/** Canada's come with their own, by its colors. */
function adviceOf(a: Hurricane, alerts: readonly WeatherAlert[] = []): Advice {
  const kind = warningKind(a);
  const own = a.advice ?? ADVICE[kind];
  if (a.advice || !["hurricane", "surge"].includes(kind)) return own;
  const tells = alerts.some((o) => warningKind(o) === "wind") ? 3 : newestTells({ ...a, description: a.description ?? "", sent: a.sent ?? "" }, alerts);
  if (tells === 1) return own;
  const { short, steps } = ADVICE.official;
  return { action: DO_SO[tells]!, short, steps: [...own.steps.flatMap((s) => (s.id === "leave" ? [] : [{ ...s, text: (tells && s.flooding) || s.text }])), ...steps] };
}

/** What to do, in a few words: "Take cover now", "Move indoors now". Red warnings about wind, hail or tornadoes all say to take cover. */
export function actionFor(a: Hurricane & Pick<WeatherAlert, "source" | "severity">, t: Translator, alerts?: readonly WeatherAlert[]): string {
  if (warningKind(a) === "thunderstorm" && slabLevel(a) === "red") return t(ADVICE.tornado.action);
  return t(adviceOf(a, alerts).action);
}

/** The order of the lists of many places' warnings: a tornado that is there, then the rank. For those of one place: `urgency`. */
export const byDanger = (a: Named & { rank: number }, b: Named & { rank: number }) => dangerRank(b) - dangerRank(a);

/** Water that rises fast is among these alerts: a flash flood warning or emergency, or a storm surge warning. */
export const isFlooding = (alerts: readonly WeatherAlert[]) => alerts.some((a) => slabLevel(a) && ["flashFlood", "surge"].includes(warningKind(a)));

/** The tornado warning and the flash flood warning, or else the storm surge warning, among a place's alerts (most urgent first), when it has both. */
export function bothDangers(alerts: readonly WeatherAlert[]): { tornado: WeatherAlert; flood: WeatherAlert } | null {
  const first = (kind: WarningKind) => alerts.find((a) => slabLevel(a) && warningKind(a) === kind);
  const [tornado, flood] = [first("tornado"), first("flashFlood") ?? first("surge")];
  return tornado && flood ? { tornado, flood } : null;
}

/** Who issued it, by name. The NWS unless the alert says otherwise. */
export function agencyOf(a: Pick<WeatherAlert, "source" | "sender">, t: Translator): string {
  switch (a.source) {
    case undefined:
    case "nws":
      return t("National Weather Service");
    case "spotter":
      return t("Spotter network, not an official warning");
    default:
      return a.sender || t("National Weather Service");
  }
}

/* ---------- The agency's own words ---------- */

/** Its text is English and the reader's language isn't: say so before it. Germany's comes in German. */
export const inEnglish = (a: Pick<WeatherAlert, "source">, t: Translator) => t.lang !== "en" && a.source !== "dwd";

/** The language of its text for `lang`, or a Spanish voice reads the English to its own rules. Undefined: the page's. */
export const langOf = (a: Pick<WeatherAlert, "source">, t: Translator) => (a.source === "dwd" ? "de" : inEnglish(a, t) ? "en" : undefined);

/** "In the words of National Weather Service"; `name`: of which warning, where there are two. Spanish joins "de el" for a service. */
export const wordsOf = (agency: string, t: Translator, name?: string) =>
  (name ? t("{name}, in the words of {agency}", { name, agency }) : t("In the words of {agency}", { agency })).replace("palabras de Servicio", "palabras del Servicio");

/** Ends a sentence: not the dot in "1.75 in", nor the one in "St. Louis" or "Hwy. 9". */
const ABBREVIATION = /(^|[\s(])(?:[A-Z]|St|Mt|Ft|Hwy|Rd|Dr|No|Co|U\.S|a\.m|p\.m|approx|vs)\.$/i;

export function sentencesOf(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < paragraph.length; i++) {
    if (!".!?".includes(paragraph[i]!)) continue;
    if (i + 1 < paragraph.length && !/\s/.test(paragraph[i + 1]!)) continue;
    const s = paragraph.slice(start, i + 1).trim();
    if (ABBREVIATION.test(s) && i + 1 < paragraph.length) continue;
    if (s) out.push(s);
    start = i + 1;
  }
  const rest = paragraph.slice(start).trim();
  if (rest) out.push(`${rest}.`);
  return out;
}

/** "TAKE COVER NOW!" → "Take cover now." The app doesn't shout, and the words stay theirs. */
function calm(sentence: string): string {
  let s = sentence
    .replace(/[!?.]*!+[!?.]*$/, ".")
    .replace(/!+/g, ",")
    .replace(/\b(NOW|NOT|DO|IMMEDIATELY|NEVER)\b/g, (m) => m.toLowerCase());
  if (/[A-Z]{3}/.test(s) && !/[a-z]{3}/.test(s.replace(/\b(now|not|do|immediately|never)\b/g, ""))) {
    s = s.toLowerCase().replace(/\b(nws|noaa|u\.s\.)(?=\W|$)/g, (m) => m.toUpperCase());
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The instruction field as paragraphs of clean sentences: hard line breaks, "* " bullets, "..." and product codes undone. */
export function officialText(instruction: string | null | undefined): string[][] {
  if (!instruction) return [];
  return instruction
    .replace(/\r/g, "")
    .replace(/PRECAUTIONARY\/PREPAREDNESS ACTIONS\s*\.*/gi, "\n\n")
    .replace(/^\s*(&&|\$\$)\s*$/gm, "\n")
    .replace(/\n\s*[*•-]\s+/g, "\n\n")
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/^\s*[*•-]\s+/, "")
        .replace(/\s+/g, " ")
        .replace(/^\s*\.{2,}\s*/, "")
        .replace(/\s*\.{2,}\s*$/, ".")
        .replace(/\s*\.{3,}\s*/g, ", ")
        .trim(),
    )
    .map((p) => sentencesOf(p).map(calm))
    .filter((p) => p.length);
}

/** Tells people to do something (rather than describing the weather or asking for reports). */
const ORDER =
  /^(for your (protection|safety),? |boaters should |mariners should |motorists should |you should |immediately |please |if .{3,110}?, )?(move|go|seek|take|get|stay|avoid|leave|evacuate|turn|shelter|do not|don't|not|never|slow down|reduce|pull|delay|remain|consider|keep|be|use|allow|find|treat|act|return|head|prepare|make sure)\b/i;
/** Not advice for staying safe: reports, websites, when the next bulletin comes. */
const HOUSEKEEPING = /\b(report|visit|www\.|https?:|weather\.gov|next (statement|update)|additional information|social media|website|dial|calling)\b/i;

/** Kinds whose official words are only used when they say the thing that matters most. */
const CORE: Partial<Record<WarningKind, RegExp>> = {
  tornado: /\b(basement|interior|inside room|lowest floor|shelter|storm cellar|safe room)\b/i,
  wind: /\b(basement|interior|inside room|lowest floor|shelter|safe room)\b/i,
  thunderstorm: /\b(basement|interior|inside|indoors|lowest floor|shelter|sturdy|well-built)\b/i,
  flashFlood: /\b(turn around|high(er)? ground|flooded|flood ?waters?)\b/i,
  squall: /\b(travel|driv|slow down|speed|headlights)/i,
  dust: /\b(pull|avoid|off the (road|pavement))/i,
  marine: /\b(harbor|life ?jackets?|shore|port)\b/i,
  tsunami: /\b(high(er)? ground|inland|beach|coast|evacuat|water)/i,
};

/** Which of those comes first, when the warning says several: the one that fits the headline. */
const FIRST: Partial<Record<WarningKind, RegExp>> = { squall: /\b(avoid|delay|allow snow squalls to pass)/i, marine: /\bharbor\b/i };

const MAX_SHORT = 170;
const bare = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, "").trim();
/** Too little on its own: "Use extra caution.", "Avoid windows." */
const isBrief = (s: string) => bare(s).length < 25;

/** Says little that `first` didn't: starts the same way, or mostly uses its words. */
function repeats(first: string, s: string): boolean {
  const words = (x: string) => bare(x).split(/ +/);
  const [a, b] = [words(first), words(s)];
  if (a[0] === b[0] && a[1] === b[1]) return true;
  const long = b.filter((w) => w.length >= 5);
  return long.length > 0 && long.filter((w) => a.includes(w)).length / long.length >= 0.5;
}

/** Only English is sorted into steps: Germany's instructions are in German, and nobody translates the NWS's. */
const readable = (a: Pick<WeatherAlert, "source">, t: Pick<Translator, "lang">) => t.lang === "en" && a.source !== "dwd";

export interface Instruction {
  text: string;
  /** Whose words they are; null for ours, which must never carry an agency's name. */
  credit: string | null;
}

/**
 * The one or two sentences under the headline: the warning's own when it has
 * a clear instruction in the reader's language, else the reviewed ones.
 */
export function shortInstruction(a: WeatherAlert, t: Translator, alerts?: readonly WeatherAlert[]): Instruction {
  const kind = warningKind(a);
  const advice = adviceOf(a, alerts);
  const ours: Instruction = { text: t(advice.short), credit: null };
  if (a.advice?.own && t.lang === "en") return { text: a.advice.own, credit: agencyOf(a, t) };
  // (In a hurricane, once it's no longer to leave: a sentence of its instruction may still say it.)
  if (!readable(a, t) || (advice !== a.advice && advice !== ADVICE[kind])) return ours;
  const action = bare(actionFor(a, t));
  const all = officialText(a.instruction)
    .flat()
    // "Take cover now" is already the headline.
    .filter((s) => ORDER.test(s) && !HOUSEKEEPING.test(s) && bare(s) !== action && bare(s).length >= 12 && s.length <= MAX_SHORT);
  const core = CORE[kind];
  const main = all.filter((s) => !core || core.test(s));
  // "If you spot a tornado, go at once..." only after one that is for everybody.
  const clear = main.filter((s) => !isBrief(s));
  const forAll = clear.filter((s) => !/^if\b/i.test(s));
  const first = forAll.find((s) => FIRST[kind]?.test(s)) ?? forAll[0] ?? clear[0];
  if (!first) return ours;
  const more = all.slice(all.indexOf(first) + 1).find((s) => first.length + 1 + s.length <= MAX_SHORT && !repeats(first, s));
  return { text: more ? `${first} ${more}` : first, credit: agencyOf(a, t) };
}

/** Where to go from a mobile home or outdoors, for the first screen of a tornado warning; null for others, and when the line above it (`said`) has it. */
export const outsideLine = (a: Named, said: string, flooding: boolean, t: Translator): string | null =>
  warningKind(a) !== "tornado" || /mobile home|outdoors|casa móvil/i.test(said) ? null : t(flooding ? OUTSIDE_FLOOD : OUTSIDE);

/** "National Weather Service: Move to a basement..."; our own words stand alone. */
export const creditLine = (i: Instruction, t: Translator) => (i.credit ? t("{agency}: {text}", { agency: i.credit, text: i.text }) : i.text);

/** Which official sentences belong to a step. */
const ABOUT: Partial<Record<Situation, RegExp>> = {
  building: /\b(basement|interior|inside room|lowest floor|well-built|sturdy building|storm cellar|safe room|away from windows|avoid windows|indoors)\b/i,
  outside: /\b(outdoors|outside|mobile home|in a vehicle)\b/i,
  road: /\b(driv\w*|roads?|roadways?|travel\w*|motorists?|vehicles?|flooded)\b/i,
  driving: /\b(headlights|hazard lights|slow down|reduce (your )?speed|if (you are |you're )?(driving|traveling|caught)|foot off the brake|pull off)\b/i,
  ground: /\bhigh(er)? ground\b/i,
  water: /\b(harbor|life ?jackets?|boaters|beach(es)?|waterways?)\b/i,
  leave: /\bevacuat\w*\b/i,
  any: /./,
};
const MAX_STEP = 260;

export interface WhatToDoStep extends Instruction {
  title: string;
}

/**
 * "What to do", by situation. A step uses the warning's own sentences when it
 * has some for that situation (credited), else the reviewed ones; each official
 * sentence appears once, in the most particular step it fits.
 */
export function stepsFor(a: WeatherAlert, t: Translator, flooding = false, alerts?: readonly WeatherAlert[]): WhatToDoStep[] {
  const { steps } = adviceOf(a, alerts);
  const said = readable(a, t)
    ? officialText(a.instruction)
        .flat()
        .filter((s) => ORDER.test(s) && !HOUSEKEEPING.test(s))
    : [];
  const mine = new Map<Situation, string[]>();
  // The narrower situations choose first: "If you are outdoors, in a mobile home..." names a building too.
  const order: Situation[] = ["outside", "driving", "leave", "water", "ground", "building", "road", "any"];
  for (const s of new Set(said)) {
    const id = order.find((x) => steps.some((step) => step.id === x) && ABOUT[x]?.test(s));
    if (!id) continue;
    const list = mine.get(id) ?? [];
    if ([...list, s].join(" ").length <= MAX_STEP) mine.set(id, [...list, s]);
  }
  const action = bare(actionFor(a, t));
  return steps.map((step) => {
    // "Slow down." says nothing next to the sentence that says why.
    const own = (mine.get(step.id) ?? []).filter((s) => bare(s) !== action && bare(s).length >= 12);
    // "Avoid windows." alone is no answer to "In a building".
    const enough = own.some((s) => !isBrief(s));
    return enough ? { title: t(step.title), text: own.join(" "), credit: agencyOf(a, t) } : { title: t(step.title), text: t((flooding && step.flooding) || step.text), credit: null };
  });
}

const OVER = /\b(cancell?ed|has ended|have ended|has expired|have expired|ended|no longer in effect)\b/i;

/** Its own headline says it's over ("The Tornado Warning has been cancelled."), and not only for part of the area. */
export function isOver(a: Pick<WeatherAlert, "event" | "headline">): boolean {
  const h = a.headline ?? "";
  return OVER.test(h) && h.toLowerCase().includes(a.event.toLowerCase()) && !/\bin effect\b/i.test(h.replace(/no longer in effect/gi, ""));
}
