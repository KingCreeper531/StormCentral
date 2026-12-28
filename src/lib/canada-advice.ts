/**
 * What Environment Canada's colors ask of people, and how loudly the app says it. It goes along with each of its alerts
 * (`advice`), so that no page has to load these words for the few who need them.
 *
 * What it means by them (canada.ca, "Colour-coded weather alerts", since November 26, 2025; as quoted by the CBC and
 * others, December 2026):
 *  - yellow: hazardous weather may cause damage, disruption or health impacts, likely moderate, localized or short;
 *  - orange: severe weather is likely to cause significant ones, that may be major, widespread or last a few days;
 *  - red: very dangerous and possibly life-threatening weather will cause extreme ones.
 * So yellow says what may happen and what to look out for, in a row. Orange and red say what to do, and lead.
 *
 * A tornado warning isn't in here: it's red whatever its color, by the rule for all countries (lib/warning-advice), as
 * tsunamis and civil orders keep theirs. A thunderstorm warning leads in yellow too, with an "if" in it: it's about the
 * next minutes, and Canada's own yellow one says "Take immediate cover if a thunderstorm approaches." So does a
 * hurricane's: whoever has to leave has to hear it. And a warning whose color can't be read leads in orange.
 *
 * The words are ours, and stand under no agency's name. Each says which page it is from (read December 2026); the "may
 * happen" is from what 21 lists of Canada's alerts of December 24 and 25, 2026 say of the kind.
 */
import { DO_SO } from "./hurricane-says";
import { ADVICE, type Advice, type AdviceStep, type SlabLevel } from "./warning-advice";

/** `level`: null for a row, which then has `meaning` under its name. In a list one that leads has what to do there, never the milder words for yellow. */
export type CanadaAdvice = Advice & {
  level: SlabLevel | null;
  meaning: string;
  /** Orange or red rain counts as the flood it brings, which Canada has no warning of its own for: beside a tornado's, nobody is sent to a basement. In yellow it would weaken the tornado's advice for a little water. */
  kind?: "flashFlood";
};

// https://www.weather.gov/safety/winter-ww, https://www.weather.gov/safety/winter-during and https://www.weather.gov/safety/winter-before
const STUCK: AdviceStep = { id: "trapped", title: "If you get stuck in your car", text: "Stay with it, where you'll be found. Run the engine about 10 minutes an hour for heat, with a window open a little and the exhaust pipe clear of snow." };
const OUTAGE: AdviceStep = { id: "indoors", title: "Indoors", text: "The power can go out. Have warm clothes, a flashlight and a charged phone ready." };
const winter = (why: string): Pick<Advice, "short" | "steps"> => ({
  short: why,
  steps: [{ id: "road", title: "Before you drive", text: "Wait if you can. If you have to go, take warm clothes, food and water, and tell somebody your way." }, STUCK, OUTAGE],
});
const SNOW = winter("Snow and wind can take away all sight of the road within moments, and roads can close.");
const ICE = winter("Roads and walkways can be coated with ice, and branches and power lines can come down under it.");
const [STAY_OFF, PUT_OFF] = ["Stay off the roads", "Put off travel if you can"];

// https://www.weather.gov/safety/wind-during. The basement that can flood and leaving when told to are from
// https://www.weather.gov/safety/flood-during: with such storms often come rain and a storm surge.
const WIND: Advice = {
  action: "Stay indoors, away from windows",
  short: "Strong wind can bring down trees and power lines. If officials tell you to leave, leave right away.",
  steps: [
    { id: "building", title: "In a building", text: "Go to an inside room, away from windows. Stay out of a basement that can flood." },
    { id: "outside", title: "In a mobile home or outdoors", text: "Go to a sturdy building. Keep away from trees and power lines. A line on the ground can be live." },
    { id: "driving", title: "If you're already driving", text: "Slow down, keep both hands on the wheel, and leave plenty of room beside trucks and trailers." },
  ],
};
// https://www.weather.gov/safety/cold-during and https://www.weather.gov/safety/winter-before
const COLD: Advice = {
  action: "Stay indoors if you can",
  short: "Bare skin can freeze within minutes. If you have to go out, cover all of it and stay dry.",
  steps: [
    { id: "outside", title: "Outdoors", text: "Wear layers, a hat and mittens, and cover your mouth. Numb, white or hard skin is freezing: go inside and get help." },
    { id: "any", title: "Indoors", text: "Change out of wet clothes right away, and bring pets inside." },
  ],
};
// https://www.weather.gov/safety/heat-during
const HEAT: Advice = {
  action: "Stay out of the heat",
  short: "Stay in the coolest place you can, and drink plenty of water.",
  steps: [
    { id: "outside", title: "Outdoors", text: "Do hard work at the coolest time of the day, and drink before you are thirsty." },
    { id: "any", title: "Around you", text: "Look in on people who are old, sick or frail. Without air conditioning, a library or a mall is cooler." },
  ],
};
// https://www.airnow.gov/wildfires/when-smoke-is-in-the-air/
const AIR: Advice = {
  action: "Stay indoors with the windows closed",
  short: "Put off hard work outside until the air is better. If you have to be out, an N95 mask keeps out smoke; a cloth one doesn't.",
  steps: [{ id: "any", title: "Wherever you are", text: "Put off hard work outside until the air is better. If you have to be out, an N95 mask keeps out smoke; a cloth one doesn't." }],
};

/**
 * For a hurricane, a storm surge and coastal flooding: not to leave, which none of its texts of those was found to say (91
 * files of December 26 to 28, 2026, one of them orange), and which nothing would take back once it's too late.
 */
const SEA: Advice = { ...ADVICE.official, action: DO_SO[0] };
const HURRICANE: Advice = { ...SEA, steps: [...ADVICE.hurricane.steps.flatMap((s) => (s.id === "leave" ? [] : [{ ...s, text: s.flooding ?? s.text }])), ...SEA.steps] };

/** By the first that fits its name. `meaning`: what may happen, and what to look out for. */
const KINDS: readonly { is: RegExp; meaning: string; orange: Advice; red: Advice }[] = [
  { is: /storm surge|flooding/i, meaning: "High water and waves can flood low shores. Stay back from the water.", orange: SEA, red: SEA },
  { is: /^(hurricane|typhoon)(?! force)/i, meaning: "Strong wind and high water are possible. Do what officials tell you.", orange: HURRICANE, red: HURRICANE },
  { is: /cold|wind chill|arctic outflow/i, meaning: "This cold can harm you outside. Cover bare skin.", orange: COLD, red: COLD },
  { is: /freez|\bice\b/i, meaning: "Roads and walkways can become icy. Put off travel if you can.", orange: { action: PUT_OFF, ...ICE }, red: { action: STAY_OFF, ...ICE } },
  { is: /blizzard|squall|blowing snow/i, meaning: "You may suddenly see nothing of the road. Put off travel if you can.", orange: { action: PUT_OFF, ...SNOW }, red: { action: STAY_OFF, ...SNOW } },
  { is: /snow|winter/i, meaning: "Travel can become difficult. Allow extra time.", orange: { action: PUT_OFF, ...SNOW }, red: { action: STAY_OFF, ...SNOW } },
  { is: /rain/i, meaning: "Water can collect on roads and in low places. Stay out of it.", orange: ADVICE.flood, red: ADVICE.flood },
  { is: /dust/i, meaning: "If dust hides the road, pull well off it and stop.", orange: ADVICE.dust, red: ADVICE.dust },
  { is: /fog/i, meaning: "You may suddenly see very little on the road. Slow down.", orange: { ...ADVICE.other, action: PUT_OFF }, red: { ...ADVICE.other, action: STAY_OFF } },
  { is: /wind|tropical storm/i, meaning: "Branches and power lines can come down. Secure loose things outside.", orange: WIND, red: WIND },
  { is: /heat|humidex/i, meaning: "This heat can harm you. Drink water and rest in the shade.", orange: HEAT, red: HEAT },
  { is: /air quality|smoke/i, meaning: "This air can harm people with a weak heart or lungs. Take it easy outside.", orange: AIR, red: AIR },
  // One nobody here has read about: in red whoever is there needs more than a text to read.
  { is: /./, meaning: "Some damage or disruption is possible. Follow its updates.", orange: ADVICE.other, red: ADVICE.official },
];

/** Without the basement: Canada's warnings of rain and high water, which often come with it, aren't "flash floods". */
const THUNDER: Advice = { ...ADVICE.thunderstorm, steps: ADVICE.thunderstorm.steps.map((s) => ({ ...s, text: s.flooding ?? s.text })) };

/**
 * Its color as the severity that stands for it everywhere: "Minor" without one, "Unknown" for one nobody here can read.
 * In French too, should it stand in the wrong field.
 */
export function canadaSeverity(color: string | null | undefined): string {
  const c = color?.trim().toLowerCase();
  if (!c || c === "none" || c === "aucun") return "Minor";
  return ({ red: "Extreme", rouge: "Extreme", orange: "Severe", yellow: "Moderate", jaune: "Moderate" } as Record<string, string>)[c] ?? "Unknown";
}

/** `severity` stands for the color (`canadaSeverity`); undefined without one, and for what goes by the rule for all countries. */
export function canadaAdvice(event: string, type: string | null | undefined, severity: string): CanadaAdvice | undefined {
  const color = ({ Extreme: "red", Severe: "orange", Unknown: "orange", Moderate: "yellow" } as const)[severity];
  if (!color || /tornado/i.test(event) || /tsunami|evacuation|shelter in place|civil|nuclear|radiological|hazardous materials/i.test(event)) return undefined;
  const warns = type === "warning";
  if (/thunderstorm/i.test(event)) {
    if (!warns) return undefined;
    const action = color === "red" ? ADVICE.tornado.action : color === "orange" ? THUNDER.action : "Go indoors if a thunderstorm comes near";
    return { ...THUNDER, action, level: color === "red" ? "red" : "orange", meaning: action };
  }
  const kind = KINDS.find(({ is }) => is.test(event))!;
  const level = !warns ? null : color !== "yellow" ? color : kind.orange === HURRICANE ? "orange" : null;
  const says = level ? kind[level] : ADVICE.other;
  return { ...says, level, meaning: level ? says.action : kind.meaning, ...(level && /rainfall/i.test(event) && { kind: "flashFlood" as const }) };
}

/** Tells people to do something. Its texts are paragraphs, and the one with what to do holds nothing else. */
const TELLS = /^(?:(?:do not|don't|never|please|be|stay|avoid|limit|move|go|seek|take|protect|prepare|secure|keep|leave|evacuate|follow|allow|consider|shelter|remain|turn|watch) )/i;
const STANDING = /^please continue to monitor|report severe weather|https?:/i;

/** What its own text tells people to do in a hurricane, a storm surge or coastal flooding, as it stands ("Don't drive through flooded roadways."); undefined for any other, and without such a paragraph. */
export function canadaTells(event: string, text: string): string | undefined {
  if (!/storm surge|coastal flooding|^hurricane(?! force)/i.test(event)) return undefined;
  return text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).find((p) => TELLS.test(p) && !STANDING.test(p));
}

/**
 * Where it stands in every list, on the map and on Android's widget (`rank`): by its kind (`kind`, lib/alerts), and by its
 * color. Any red warning comes before all that isn't red, any orange one before the yellow ones, a yellow storm surge
 * included. Only what leads in yellow too keeps its place: tornadoes, thunderstorms, hurricanes, tsunamis.
 */
export function canadaRank(event: string, type: string | null | undefined, severity: string, kind: number): number {
  // The sea on the shore is one danger under two names, and may mean leaving: before "stay indoors" for the wind.
  const base = /flooding/i.test(event) ? Math.max(kind, 78) : kind;
  const advice = canadaAdvice(event, type, severity);
  if (!advice || type !== "warning") return kind;
  if (advice.level === "red") return Math.max(base, 80 + base / 10);
  if (/thunderstorm/i.test(event)) return severity === "Moderate" ? base : base + 1;
  return advice.level ? Math.max(base, 60 + base / 25) : Math.min(base, 44);
}
