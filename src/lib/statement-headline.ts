/**
 * What a Special Weather Statement is about: the weather service's own headline, "PATCHY BLACK ICE THIS MORNING", in
 * normal letters. The other one it sends only says who issued it and when. Android has the same in StatementHeadline.java,
 * and statement-headline-checks.json holds both to the same answers: change them together.
 */
import type { WeatherAlert } from "./api/types";
import { US_STATES } from "./us-states";

/** Names wherever they stand. Not "may" and "march", which are mostly no months. */
const NAMES = new RegExp(`\\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|april|june|july|august|september|october|november|december|christmas(?: eve| day)?|thanksgiving|new year(?:'s)?(?: eve| day)?|${Object.values(US_STATES).join("|").toLowerCase()})\\b`, "gi");
/** The states' letters, without those that are words or parts of names ("in", "me"). */
const CAPITALS = new RegExp(`\\b(?:am|pm|[aecmph][sd]t|ak[sd]t|chst|utc|nws|noaa|us|[ns][ew]|(?!as|de|gu|hi|i[dn]|m[aep]|o[hkr]|pr|vi)(?:${Object.keys(US_STATES).join("|").toLowerCase()})|i(?=-\\d))\\b`, "g");
/** In the names of areas, and mostly no name in a headline: "Lake" is a county too. */
const PLAIN = /^(?:(?:north|south)?(?:east|west)?(?:ern)?|north|south|central|inland|coastal|interior|upper|lower|greater|lake|valley|valleys|mountains|hills|foothills|counties|areas?)$/;

/** How the text writes its names: "Taconics". Only within a sentence, where a capital means one, and none it also writes small. */
function namesIn(text: string, areas: string): Map<string, string> {
  const names = new Map<string, string>(), small = new Set(["today", "tonight"]);
  for (const m of areas.matchAll(/[A-Za-z']+/g)) if (/^[A-Z][a-z]/.test(m[0]) && !PLAIN.test(m[0].toLowerCase())) names.set(m[0].toLowerCase(), m[0]);
  for (const m of text.matchAll(/([a-z0-9,;]) +([A-Za-z']+)/g)) if (/^[A-Z]['a-z]*[a-z][A-Za-z']*$/.test(m[2]!)) names.set(m[2]!.toLowerCase(), m[2]!);
  for (const m of text.matchAll(/[A-Za-z']+/g)) if (/^[a-z]/.test(m[0])) small.add(m[0]);
  for (const word of small) names.delete(word);
  return names;
}

const MOST = 120;
/**
 * Not more than a glance takes, and never cut within a sentence: of several those that fit; of a storm's, which goes on
 * with up to a dozen counties, what it is ("A line of strong thunderstorms"). Any other long one stays whole.
 */
function shortened(line: string): string {
  const [first, ...more] = line.split(/\.{2,} +\.{2,}/).map((s) => s.trim().replace(/^[a-z]/, (c) => c.toUpperCase()));
  let out = first!;
  for (const s of more) {
    if (out.length + 2 + s.length > MOST) break;
    out += `. ${s}`;
  }
  return (out.length > MOST && /^(.{4,70}?) will (?:impact|affect) /i.exec(out)?.[1]) || out;
}

export function statementHeadline(nws: string, text: string, areas: string): string {
  const line = nws.replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "");
  if (/[a-z]/.test(line)) return shortened(line);
  const names = namesIn(text.replace(/\s+/g, " "), areas);
  const calm = line
    .toLowerCase()
    .replace(/[a-z']+/g, (word) => names.get(word) ?? word)
    .replace(NAMES, (name) => name.replace(/(^| )[a-z]/g, (c) => c.toUpperCase()))
    .replace(CAPITALS, (word) => word.toUpperCase());
  return shortened(calm.replace(/^[^a-zA-Z0-9]*[a-z]/, (c) => c.toUpperCase()));
}

export const isStatement = (a: Pick<WeatherAlert, "event">) => /^special weather statement$/i.test(a.event);
/** What it's about, for a line in a list; null when the office gave it no headline of its own. */
export const statementAbout = (a: Pick<WeatherAlert, "event" | "headline" | "description" | "areaDesc">): string | null => (isStatement(a) && a.headline && !/^special weather statement issued /i.test(a.headline) ? headlineOf(a) : null);
/** The alert's headline as a notification says it: of a Special Weather Statement in normal letters, of any other as it came. */
export const headlineOf = (a: Pick<WeatherAlert, "event" | "headline" | "description" | "areaDesc">): string =>
  isStatement(a) ? statementHeadline(a.headline ?? "", a.description, a.areaDesc) : (a.headline ?? "");
