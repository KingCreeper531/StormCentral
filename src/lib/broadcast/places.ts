/**
 * Where a warning is, for viewers who may live anywhere: the towns its text
 * names, or else its counties or forecast zones, and always the state in full.
 * Read from the warning's own text and area list, never guessed from the map.
 */
import type { StormMotion, WeatherAlert } from "../api/types";
import type { Translator } from "../i18n/core";
import { parseEventMotion } from "../science/storm-motion";
import { US_STATES } from "../us-states";
import { PROVINCES, stateAtEnd } from "../us-states-in-text";

export interface WarnedPlaces {
  /** Towns in the text's own order, which starts with the largest or the first in the storm's way. */
  towns: string[];
  /** Counties without the word: "Red Willow". The names as they are when they aren't all counties. */
  areas: string[];
  /** Full names, the state with the most counties first. */
  states: string[];
  /** Louisiana has parishes. "names": forecast zones, cities that belong to no county, Alaska and the territories. */
  kind: "counties" | "parishes" | "names";
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const unique = (list: string[]) => [...new Set(list)];

/** "A, B and C" → each name; some offices write them in columns instead: "A...      B...". A name with "and" in it inside brackets stays whole. */
export const placeNames = (list: string) =>
  list
    .split(!list.includes(",") && /\.{2,}|\S {3,}\S/.test(list) ? /\.{2,}|\n| {3,}/ : /\.{2,}/)
    .flatMap((part) => oneLine(part).split(/,\s*(?:and\s+)?|\s+and\s+/))
    .map((s) => s.trim())
    .filter((s) => s && s.length <= 40);

/** Some offices list everything on the map: "Audra State Park", "Iraan Municipal Airport". */
export const NO_TOWN = / (?:Park|Airport|Airfield|Airpark|Campground|Campsite|Recreation Area|State Forest|National Forest|Forest Preserve|Wildlife Area|Refuge|Speedway|Raceway|Stadium|Fairgrounds|Marina|Rest Area|Boat Ramp|Boat Launch)$/i;

/** "Mainly rural areas of East Central Franklin County." */
export const RURAL = /\brural areas?\b/i;

/** The towns in "* Locations impacted include...": up to the empty line, or the dot at the end of a line that isn't the one of "Port St." or one of three. */
function townsIn(text: string): string[] {
  const m = /\b(?:locations|cities|communities|areas|places)[^.]{0,60}\binclude(?:s|d)?(?:\.\.\.|:)\s*\n?([\s\S]*?)(?:(?<!\.|\b(?:St|Ste|Mt|Ft|Pt))\.\s*(?:\n|$)|\n\s*\n|$)/i.exec(text);
  const all = m ? unique(placeNames(m[1]!)).filter((n) => !RURAL.test(n)) : [];
  const towns = all.filter((n) => !NO_TOWN.test(n));
  return towns.length ? towns : all;
}

/** "Southeastern", "West central", "Far northern": which part of a county, before its name. */
export const PART = /^(?:(?:the|far|extreme)\s+)*(?:(?:north|south|east|west)\s+central|central|(?:north|south)?(?:east|west)ern|northern|southern)\s+(?:and\s+)?/i;
const countyName = (s: string) => {
  let out = s.trim();
  while (PART.test(out)) out = out.replace(PART, "");
  return out;
};

export interface County {
  name: string;
  state: string;
}

/** The counties in "* Tornado Warning for..." and the line of names under an update's codes, with their states. */
function countiesIn(text: string): County[] {
  const out: County[] = [];
  const list = /\bfor\.\.\.\s*\n([\s\S]*?)\n\s*\n?\s*\*/i.exec(text)?.[1] ?? "";
  for (const line of list.split(/\.\.\.\s*(?:\n|$)/)) {
    const m = /^(.*?)\s+(County|Parish|Borough|Municipality|Census Area)\s+in\s+(.*)$/.exec(oneLine(line));
    const state = m && stateAtEnd(m[3]!);
    if (state) out.push({ name: countyName(m[1]!), state });
  }
  if (out.length) return out;
  // "Hitchcock NE-Red Willow NE-"
  const row = /^((?:[A-Z][A-Za-z.' ]+ [A-Z]{2}-\s*)+)$/m.exec(text)?.[1];
  for (const item of row?.split("-") ?? []) {
    const m = /^\s*(.+) ([A-Z]{2})$/.exec(item);
    if (m && US_STATES[m[2]!]) out.push({ name: m[1]!, state: US_STATES[m[2]!]! });
  }
  return out;
}

/** The counties in the NWS's area list: "Kanawha, WV; Putnam, WV". */
export function countiesOf(areaDesc: string): County[] {
  return areaDesc.split(/;\s*/).flatMap((item) => {
    const m = /^(.+),\s*([A-Z]{2})$/.exec(item.trim());
    return m && US_STATES[m[2]!] ? [{ name: m[1]!, state: US_STATES[m[2]!]! }] : [];
  });
}

/** Where the areas the NWS lists aren't counties. */
const NO_COUNTIES = new Set(["AK", "DC", "PR", "VI", "GU", "AS", "MP"].map((code) => US_STATES[code]!));
/** Baltimore, St. Louis and Carson City; Virginia's cities are all "City of ...", its James City is a county. */
const CITY_STATES = new Set(["MD", "MO", "NV"].map((code) => US_STATES[code]!));
const isCounty = (c: County) => !NO_COUNTIES.has(c.state) && !/^City of /.test(c.name) && !(CITY_STATES.has(c.state) && c.name.endsWith(" City"));

/** What a warning's text (`text` for one that arrived without it) and area list say about where it is. */
export function warnedPlaces(a: Pick<WeatherAlert, "areaDesc" | "description" | "states"> & Partial<Pick<WeatherAlert, "id" | "source">>, text?: string | null): WarnedPlaces {
  if (a.source === "eccc") {
    const province = PROVINCES[/^eccc-([A-Z]{2})/.exec(a.id ?? "")?.[1] ?? ""];
    return { towns: [], areas: unique(a.areaDesc.split(";").map(oneLine).filter(Boolean)), states: province ? [province] : [], kind: "names" };
  }
  const body = a.description || text || "";
  const listed = countiesOf(a.areaDesc);
  const counties = listed.length ? listed : countiesIn(body);
  const n = new Map<string, number>();
  for (const c of counties) n.set(c.state, (n.get(c.state) ?? 0) + 1);
  // The codes at the top name the states too, when nothing else does: "NEC087-145-".
  if (!n.size) for (const code of a.states ?? [...body.matchAll(/^([A-Z]{2})[CZ]\d{3}[->]/gm)].map((m) => m[1]!)) if (US_STATES[code]) n.set(US_STATES[code], 1);
  return {
    towns: townsIn(body),
    // Forecast zones are listed without a state: "Le Sueur; Rice; Blue Earth".
    areas: unique(counties.length ? counties.map((c) => c.name) : a.areaDesc.split(";").map(oneLine).filter(Boolean)),
    states: [...n].sort((x, y) => y[1] - x[1]).map(([state]) => state),
    kind: !counties.length || !counties.every(isCounty) ? "names" : counties.every((c) => c.state === US_STATES.LA) ? "parishes" : "counties",
  };
}

const listed = (items: readonly string[], t: Translator) => (items.length < 2 ? (items[0] ?? "") : t("{list} and {last}", { list: items.slice(0, -1).join(", "), last: items.at(-1)! }));

/** The state in words, or in two letters where there's no room. */
function stateWords(states: readonly string[], t: Translator, short: boolean): string {
  const code = (name: string) => [US_STATES, PROVINCES].flatMap((all) => Object.keys(all).filter((k) => all[k] === name))[0] ?? name;
  return listed(short ? states.map(code) : states, t);
}

const MORE = { names: "{list} and {n} more", counties: "{list} and {n} more counties", parishes: "{list} and {n} more parishes" } as const;

/** Up to `max` names with how many more there are: "Nitro, Winfield, Eleanor and 10 more". */
function some(all: readonly string[], max: number, t: Translator, what: WarnedPlaces["kind"] = "names"): string {
  if (all.length <= max + (max > 1 ? 1 : 0)) return listed(all, t);
  // One more of them reads oddly with the word in the plural.
  const n = all.length - max;
  return t(MORE[n > 1 ? what : "names"], { list: all.slice(0, max).join(", "), n });
}

/**
 * The place line, best first: the picture takes the first that fits. Names of
 * towns, else counties or zones; the place on air comes first when the warning names it.
 */
export function placeLines(p: WarnedPlaces, t: Translator, o: { first?: string; max: number; short?: boolean }): string[] {
  const states = stateWords(p.states, t, false);
  // The District of Columbia is both.
  const line = (names: string, short = false) => unique([names, names === states ? states : stateWords(p.states, t, short)]).filter(Boolean).join(", ");
  const towns = o.first && p.towns.includes(o.first) ? [o.first, ...p.towns.filter((x) => x !== o.first)] : p.towns;
  const name = (max: number): string => {
    if (towns.length) return some(towns, max, t);
    const { areas, kind } = p;
    const which = some(areas, max, t, kind);
    if (!areas.length || kind === "names" || areas.length > max + (max > 1 ? 1 : 0)) return which;
    if (areas.length === 1) return kind === "parishes" ? t("{name} Parish", { name: which }) : t("{name} County", { name: which });
    return kind === "parishes" ? t("{names} Parishes", { names: which }) : t("{names} Counties", { names: which });
  };
  const lines: string[] = [];
  for (let max = o.max; max >= 1; max--) lines.push(line(name(max)));
  if (o.short) lines.push(line(name(1), true));
  return unique(lines).filter(Boolean);
}

/** The storm's motion in the text's last lines, "TIME...MOT...LOC 2237Z 226DEG 25KT 4009 10085", for a warning that arrived without it. */
export function motionIn(text: string | null | undefined, sent: string): StormMotion | null {
  const m = /TIME\.\.\.MOT\.\.\.LOC\s+(\d{2})(\d{2})Z\s+(\d{1,3})DEG\s+(\d{1,3})KT\s+([\d\s]+)/.exec(text ?? "");
  const day = Date.parse(sent);
  if (!m || !Number.isFinite(day)) return null;
  const at = new Date(day);
  at.setUTCHours(Number(m[1]), Number(m[2]), 0, 0);
  // Sent just after midnight about a storm seen just before it.
  if (at.getTime() - day > 12 * 3_600_000) at.setUTCDate(at.getUTCDate() - 1);
  return parseEventMotion(`${at.toISOString()}...storm...${m[3]}DEG...${m[4]}KT...${m[5]!.trim()}`);
}
