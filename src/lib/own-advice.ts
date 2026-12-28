/**
 * What to do about any alert of the weather service, in a line of ours, for whoever reads the app in another language than
 * the service writes: its own text and headline are English, and nobody translates them. For notifications and above the
 * full text. By the first that fits the event's name; the words are keys for `t`. In Android: OwnAdvice.java, the same
 * list (own-advice.test.ts). Most are the reviewed ones of warning-advice and canada-advice; those that aren't, by the
 * pages weather.gov/safety/safeboating, /ripcurrent, /wildfire and /winter-avalanche (December 2026).
 */
import type { WeatherAlert } from "./api/types";
import { calledEvent } from "./alerts";
import type { Translator } from "./i18n/core";
import { actionFor, BOTH_ADVICE, inEnglish, shortInstruction, slabLevel, warningKind } from "./warning-advice";

export const OWN_ADVICE: readonly [RegExp, ...string[]][] = [
  [/tornado (warning|emergency)|extreme wind warning/i, "Take cover now"],
  [/special marine warning/i, "Move to safe harbor now"],
  [/thunderstorm warning/i, "Move indoors now"],
  [/flash flood (warning|emergency)|dam break/i, "Move to higher ground now"],
  [/flood warning/i, "Stay out of flood water"],
  [/(snow squall|dust storm) warning/i, "Stay off the roads now"],
  [/tsunami warning/i, "Get away from the shore now"],
  [/tsunami advisory/i, "Stay out of the water and away from beaches and waterways."],
  [/(storm surge|hurricane|typhoon) warning/i, "Do what officials tell you"],
  [/evacuation|shelter in place|civil|nuclear|radiological|hazardous materials|law enforcement|^fire warning/i, "Follow local officials now"],
  [/small craft|gale|^storm w|hurricane force|hazardous seas|freezing spray|brisk wind|lake wind/i, "Stay in harbor, or head for one, and wear a life jacket."],
  [/ watch$/i, "Stay informed and be ready to act if a warning is issued."],
  [/tropical storm warning|high wind/i, "Strong wind can bring down trees and power lines. If officials tell you to leave, leave right away."],
  [/(extreme cold|wind chill) warning/i, "Bare skin can freeze within minutes. If you have to go out, cover all of it and stay dry."],
  [/cold|wind chill/i, "This cold can harm you outside. Cover bare skin."],
  [/wind advisory/i, "Branches and power lines can come down. Secure loose things outside."],
  [/heat/i, "Stay in the coolest place you can, and drink plenty of water."],
  [/ice storm|freezing rain/i, "Put off travel if you can", "Roads and walkways can be coated with ice, and branches and power lines can come down under it."],
  [/(blizzard|winter storm|lake effect snow) warning/i, "Put off travel if you can", "Snow and wind can take away all sight of the road within moments, and roads can close."],
  [/winter|snow/i, "Travel can become difficult. Allow extra time."],
  [/fog/i, "You may suddenly see very little on the road. Slow down."],
  [/smoke|air quality/i, "Put off hard work outside until the air is better. If you have to be out, an N95 mask keeps out smoke; a cloth one doesn't."],
  [/dust/i, "If dust hides the road, pull well off it and stop."],
  [/(coastal|lakeshore) flood|high surf/i, "High water and waves can flood low shores. Stay back from the water."],
  [/flood/i, "Water can collect on roads and in low places. Stay out of it."],
  [/rip current|beach hazards/i, "Stay out of the water, or swim only where there's a lifeguard."],
  [/red flag|extreme fire/i, "Don't light any fire outside: it could spread fast."],
  [/avalanche/i, "Stay off steep snow slopes, and off the ground below them."],
];

type Of = Pick<WeatherAlert, "event" | "tags" | "source" | "severity" | "category"> & Partial<Pick<WeatherAlert, "description" | "sent">>;

/** "Refúgiate ahora."; "" in English, for other countries' alerts, and where nothing here fits. */
export function ownLine(a: Of, t: Translator): string {
  if (t.lang === "en" || (a.source ?? "nws") !== "nws") return "";
  const event = calledEvent(a);
  // One to act on now: the page's own words, which go by its tags too. A storm with destructive wind sends to shelter, not only indoors.
  if (slabLevel(a) && warningKind(a) !== "other") return `${actionFor(a, t)}.`;
  const [, ...words] = OWN_ADVICE.find(([is]) => is.test(event)) ?? [];
  return words.map((w) => t(w).replace(/([^.])$/, "$1.")).join(" ");
}

/** The same for the full text's page, with where to go for a warning to act on. `flooding`: a flash flood or storm surge is there too, and nobody is sent to a basement. */
export function ownWords(a: WeatherAlert, flooding: boolean, t: Translator): string {
  const line = ownLine(a, t);
  if (!line || !inEnglish(a, t) || ["other", "watch", "official"].includes(warningKind(a))) return line;
  return `${line} ${flooding && ["tornado", "wind"].includes(warningKind(a)) ? t(BOTH_ADVICE.tornadoLeads) : shortInstruction(a, t).text}`;
}
