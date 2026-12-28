/**
 * Radar's "All US" (near the border "US and Canada"): every official warning in effect, and how much of that is known.
 * The storms' warnings lead as squares; the others stand under them by their kind, the most dangerous kind first. Of
 * the watches, advisories and statements only their number is told.
 */
import type { RadarData } from "@/components/radar/use-radar-data";
import { alertCategory, alertsUnknown, HAZARD_COLORS, inNationalList } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { BROADCAST_EVENTS } from "./broadcast/warnings";
import { trueTime } from "./feeds/true-time";
import { isOldList, isTest } from "./opening";
import { US_STATES } from "./us-states";
import { PROVINCES } from "./us-states-in-text";
import { statesOf } from "./us-state-at";
import { dangerRank, slabLevel } from "./warning-advice";

/** Tornado, extreme wind, severe thunderstorm and flash flood warnings: the ones with a square of their own. */
export const isStorm = (a: Pick<WeatherAlert, "event">): boolean => (BROADCAST_EVENTS as readonly string[]).includes(a.event);

/** Orders for the people there, whose names don't say "warning". */
const ORDERS = new Set(["Evacuation Immediate", "Civil Emergency Message"]);

type Told = "warnings" | "watches" | "advisories" | "statements";
const TOLD = { warning: "warnings", watch: "watches", advisory: "advisories", statement: "statements" } as const;
/** What an alert counts as; null for what isn't an alert for people at a place (an outlook's discussion, a test). */
function toldAs(a: WeatherAlert): Told | null {
  const category = a.category ?? alertCategory(a.event);
  if (category === "discussion" || isTest(a)) return null;
  if (ORDERS.has(a.event)) return "warnings";
  if (category !== "marine") return TOLD[category];
  return /Warning$/.test(a.event) ? "warnings" : /Watch$/.test(a.event) ? "watches" : /Advisory$/.test(a.event) ? "advisories" : "statements";
}

const atSea = (a: WeatherAlert) => (a.source ?? "nws") === "nws" && (alertCategory(a.event) === "marine" || a.event === "Special Marine Warning");

/** A flood's area, and a storm's, is drawn by hand; the others are made of whole counties and forecast zones. */
export const howDrawn = (a: WeatherAlert) => (atSea(a) ? "sea" : /^(?:Flood|Flash Flood|Dust Storm|Snow Squall)/.test(a.event) ? "drawn" : "zones");

/** Where a warning is: states (or Canada's provinces) by their two letters. None for the islands of Micronesia, Palau and the Marshalls. */
export function codesOf(a: WeatherAlert): readonly string[] {
  if (a.source === "eccc") return (a.id.split("-")[1] ?? "").split("/").filter((code) => code in PROVINCES);
  const own = a.states?.filter((code) => code in US_STATES);
  return own?.length ? own : statesOf(a, howDrawn(a));
}

export interface WarningGroup {
  event: string;
  warnings: WeatherAlert[];
  /** Of the ones for boats: their places are off a coast, not in a state. */
  sea: boolean;
}

/** The places of a group, by their letters, and how many of what they are when that can be said in a few words. */
export interface Places {
  codes: string[];
  /** Some are on islands that are no state's or territory's. */
  elsewhere: boolean;
  /** The one place all of them are in, when there's only one. */
  only: string | null;
  /** All zero when a count would leave some out: Puerto Rico and the Northwest Territories are neither. Then the letters alone say it. */
  states: number;
  provinces: number;
  dc: boolean;
}
const TERRITORIES = new Set(["PR", "VI", "GU", "MP", "AS", "NT", "NU", "YT"]);
export function placesOf({ warnings, sea }: WarningGroup): Places | null {
  const each = warnings.map(codesOf);
  // The tidal Potomac is off Maryland and Virginia: Washington has no coast.
  const codes = [...new Set(each.flat())].filter((code) => !(sea && code === "DC")).sort();
  if (!codes.length) return null;
  const elsewhere = warnings.some((a, i) => a.geometry && !each[i]!.length);
  const placed = each.every((c) => c.length);
  const countable = placed && !codes.some((code) => TERRITORIES.has(code));
  const dc = countable && codes.includes("DC");
  const provinces = countable ? codes.filter((code) => code in PROVINCES).length : 0;
  return { codes, elsewhere, only: placed && codes.length === 1 ? codes[0]! : null, states: countable ? codes.length - provinces - Number(dc) : 0, provinces, dc };
}

const LEVELS = { red: 2, orange: 1, none: 0 } as const;
/** First what to act on right away, then by rank, a kind on land before one at sea; of equals in the weather service's own order. */
const ORDER = new Map(Object.keys(HAZARD_COLORS).map((event, i) => [event, i]));
function danger({ warnings }: WarningGroup): [level: number, rank: number, order: number] {
  const most = (of: (a: WeatherAlert) => number) => Math.max(...warnings.map(of));
  const level = (a: WeatherAlert) => LEVELS[slabLevel(a) ?? (ORDERS.has(a.event) ? "orange" : "none")];
  return [most(level), most(dangerRank), -(ORDER.get(warnings[0]!.event) ?? ORDER.size)];
}

/** Warnings by their kind, the most dangerous kind first. */
export function inGroups(warnings: readonly WeatherAlert[]): WarningGroup[] {
  const groups = new Map<string, WarningGroup>();
  for (const a of warnings) {
    const group = groups.get(a.event);
    if (group) group.warnings.push(a);
    else groups.set(a.event, { event: a.event, warnings: [a], sea: atSea(a) });
  }
  return [...groups.values()]
    .map((group) => ({ group, of: danger(group) }))
    .sort((x, y) => y.of[0] - x.of[0] || y.of[1] - x.of[1] || y.of[2] - x.of[2] || x.group.event.localeCompare(y.group.event))
    .map(({ group }) => group);
}

/** What is known of a list: all of it, some, nothing yet, nothing at all, or not asked for (switched off under Layers). */
export type Known = "whole" | "some" | "loading" | "failed" | "off";

/** What the hazard map's own list, the only one with all the kinds, can say now. `list`: null while it's switched off. */
export function knownOf(list: RadarData["alerts"]["list"], now: number): Known {
  if (!list) return "off";
  // The weather service's comes first; the others are outlooks, and other countries'.
  const [nws] = list.sources;
  const answer = nws?.data ? list.data?.answers[0] : undefined;
  if (!nws || !answer) return nws && alertsUnknown(nws, now) ? "failed" : "loading";
  // At first only what's near the place is here.
  if (answer.part) return alertsUnknown(nws, now) ? "some" : "loading";
  const kept = answer.kept?.nws;
  // (`read` and `asOf` are our server's times, the others this device's.)
  const made = Math.min(kept != null ? trueTime(kept) : trueTime(nws.dataUpdatedAt), answer.read?.nws ?? Infinity, answer.asOf ?? Infinity);
  const lacks = alertsUnknown(nws, now) || !!answer.missing?.length || (answer.failed.includes("nws") && kept == null);
  return lacks || isOldList(made, now) ? "some" : "whole";
}

export interface Everything {
  /** With a square of their own. */
  squares: WeatherAlert[];
  /** Under them. */
  groups: WarningGroup[];
  /** How many warnings those are. */
  others: number;
  also: { watches: number; advisories: number; statements: number };
  /** Of the hazard map's list, which has every kind but the storms'. */
  known: Known;
  /** Every warning in effect: null when somebody could be missing one. */
  count: number | null;
}

/** What Radar's warnings are, in the words of use-radar-data. */
type Lists = Pick<RadarData["alerts"], "national" | "warnings" | "noOutline" | "lacking" | "nationalFailed" | "warningsOld" | "canada" | "listed" | "list">;

/** Every official warning in effect in the US, and in Canada where that is in reach. */
export function everything({ national, warnings, noOutline, lacking, nationalFailed, warningsOld, canada, listed, list }: Lists, now: number): Everything {
  const known = knownOf(list, now);
  const country = [...warnings, ...noOutline];
  const squares = [...country.filter(isStorm), ...(canada?.storms ?? [])];
  const seen = new Set(squares.map((a) => a.id));
  // The storm-based list is the first to know of its warnings, and when they're over.
  const map = known === "loading" ? [] : listed.filter((a) => (a.source ?? "nws") === "nws" && !(national.data && a.event.endsWith("Warning") && inNationalList(a)));
  const others: WeatherAlert[] = [];
  const also = { watches: 0, advisories: 0, statements: 0 };
  for (const a of [...country, ...map, ...(canada?.alerts ?? [])]) {
    const as = seen.has(a.id) ? null : toldAs(a);
    seen.add(a.id);
    if (as === "warnings") others.push(a);
    else if (as) also[as]++;
  }
  // An archive that stands in, a message that nobody can read, an old list: each may lack some.
  const unread = national.data?.unread || (lacking && !noOutline.length);
  const whole = known === "whole" && national.data && !national.data.from && !unread && !nationalFailed && !warningsOld && canada?.known !== false;
  return { squares, groups: inGroups(others), others: others.length, also, known, count: whole ? squares.length + others.length : null };
}
