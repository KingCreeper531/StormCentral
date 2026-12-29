/**
 * What a warning is about, from the codes in it: MeteoAlarm's awareness types, which Norway uses too, OASIS's event
 * terms, and the German service's groups. Only codes that were seen in real files or stand in their list. Free text isn't
 * guessed at, but for Germany's fixed names; without a code it's "other", and the issuer's own name stands alone.
 */
import type { Danger } from "./types";

/** "1; Wind" (MeteoAlarm). */
const AWARENESS: Record<string, Danger> = {
  "1": "wind", "2": "snow-ice", "3": "thunderstorm", "4": "fog", "5": "heat", "6": "cold", "7": "coast", "8": "fire", "9": "avalanche", "10": "rain", "12": "flood", "13": "rain-flood",
};
/** OASIS Event Terms, those that real files here had, by what these files said beside them. */
const TERMS: Record<string, Danger> = {
  "OET-051": "cyclone", "OET-066": "dust", "OET-098": "heat", "OET-100": "waves", "OET-122": "thunderstorm", "OET-159": "rain", "OET-194": "thunderstorm", "OET-218": "wind", "OET-221": "wind",
};
/** What Norway calls those that its awareness type puts under another roof: icing on ships isn't a coast's danger, nor is blowing snow rain. */
const NORWAY: Record<string, Danger> = { blowingSnow: "snow", snow: "snow", icing: "ship-ice", ice: "ice", gale: "wind", wind: "wind", rain: "rain", rainFlood: "flood", stormSurge: "storm-surge", lightning: "thunderstorm", forestFire: "fire", polarLow: "wind" };
/** Finland's event codes, Iceland's types, Algeria's and New Zealand's fixed names: each only as its real files write it. */
const NAMED: Record<string, Danger> = { seaWind: "wind", "Snow storm": "snow", PLUIE: "rain", thunderstorm: "thunderstorm" };
const GERMANY: readonly [RegExp, Danger][] = [
  [/GEWITTER/, "thunderstorm"], [/SCHNEE/, "snow"], [/REGEN/, "rain"], [/GLÄTTE|GLATTEIS/, "ice"], [/FROST/, "cold"], [/NEBEL/, "fog"], [/HITZE|WÄRMEBELASTUNG/, "heat"], [/BÖEN|WIND|STURM|ORKAN/, "wind"],
];

export function dangerOf(codes: readonly (readonly [name: string, value: string])[], event: string): Danger {
  const get = (name: string) => codes.find(([n]) => n === name)?.[1];
  const norway = NORWAY[get("eventType") ?? ""];
  if (norway) return norway;
  const awareness = AWARENESS[/^\s*(\d{1,2})\s*;/.exec(get("awareness_type") ?? "")?.[1] ?? ""];
  if (awareness) return awareness;
  if (get("PROFILE_VERSION") && get("II")) return GERMANY.find(([re]) => re.test(event.toUpperCase()))?.[1] ?? "other";
  const named = NAMED[codes.find(([n, v]) => (n === "alertType" || n.startsWith("profile:cap:https://alerts.fmi.fi/")) && NAMED[v])?.[1] ?? event];
  if (named) return named;
  const term = codes.find(([n]) => /^OET:/.test(n))?.[1];
  const known = TERMS[term ?? ""];
  if (!known) return "other";
  // Madagascar sends "Strong wind" with the code for rain: where the words plainly say another one, neither is ours to choose.
  const said = SAYS.find(([re]) => re.test(event))?.[1];
  return said && said !== known && !SAYS.some(([re, d]) => d === known && re.test(event)) ? "other" : known;
}
/** Only to catch a code that its own words speak against. */
const SAYS: readonly [RegExp, Danger][] = [
  [/\b(wind|vientos?|vent|ventos\w*)\b/i, "wind"], [/\b(rain|lluvias?|pluies?)\b/i, "rain"], [/\b(thunderstorms?|tormentas?|orages?)\b/i, "thunderstorm"], [/\b(sea|seas|swells?|waves?|oleajes?)\b/i, "waves"],
  // Panama's and the Turks and Caicos' high tides come with the code for waves: the danger is water over the shore.
  [/\bmareas?\b/i, "coast"],
  [/\b(heat|calor|temperaturas m[aá]ximas)\b/i, "heat"], [/\b(dust|sand|haze|polvo|poussi[eè]re)\b/i, "dust"], [/\b(floods?|inundaci[oó]n\w*)\b/i, "flood"], [/\b(cyclone|hurricane|huracán|typhoon)\b/i, "cyclone"],
];
