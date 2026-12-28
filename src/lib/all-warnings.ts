/**
 * Radar's "All US" (near the border "US and Canada"): every official warning in effect, and how much of that is known.
 * The storms' warnings lead as squares, and with them the few others that nobody may have to look for; the rest stand
 * under them by their kind, the most dangerous kind first. Of the watches, advisories and statements only their number
 * is told.
 */
import type { RadarData } from "@/components/radar/use-radar-data";
import { startsAt } from "./alert-when";
import { endsAt } from "./alerting/told";
import { alertCategory, alertsUnknown, baseRank, inNationalList } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { ORDERS } from "./broadcast/place-alerts";
import { byDangerThenEnd, isEvent } from "./broadcast/warnings";
import { canadaColor } from "./canada";
import { trueTime } from "./feeds/true-time";
import type { PolygonalGeometry } from "./geo";
import { isOldList, isTest } from "./opening";
import { US_STATES } from "./us-states";
import { PROVINCES } from "./us-states-in-text";
import { statesOf } from "./us-state-at";
import { slabLevel, toCover, warningKind } from "./warning-advice";

const isUs = (a: WeatherAlert) => (a.source ?? "nws") === "nws";
/** Tornado, extreme wind, severe thunderstorm and flash flood warnings: the ones with a square of their own. */
export const isStorm = (a: Pick<WeatherAlert, "event">): boolean => isEvent(a.event);

/** What the authorities tell people to do or to know, whatever the weather: evacuate, shelter in place, 911 can't be called. */
const isOrder = (a: WeatherAlert) => ORDERS.includes(a.event) || a.event === "Local Area Emergency" || warningKind(a) === "official";

/** Sent the same way, by the police, and no word of a danger at a place. */
const NOTICES = new Set(["Child Abduction Emergency", "Blue Alert"]);

type Told = "warnings" | "watches" | "advisories" | "statements" | "notices";
const TOLD = { warning: "warnings", watch: "watches", advisory: "advisories", statement: "statements" } as const;
/** What an alert counts as; null for what isn't an alert for people at a place (an outlook's discussion, a test). */
function toldAs(a: WeatherAlert): Told | null {
  const category = a.category ?? alertCategory(a.event);
  if (category === "discussion" || isTest(a)) return null;
  if (NOTICES.has(a.event)) return "notices";
  if (ORDERS.includes(a.event)) return "warnings";
  if (category !== "marine") return TOLD[category];
  return /Warning$/.test(a.event) ? "warnings" : /Watch$/.test(a.event) ? "watches" : /Advisory$/.test(a.event) ? "advisories" : "statements";
}

const atSea = (a: WeatherAlert) => isUs(a) && (alertCategory(a.event) === "marine" || a.event === "Special Marine Warning");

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

/** How many of a group haven't begun, and how many Canada has in orange: a red one has a square of its own. */
export const startLater = ({ warnings }: WarningGroup, now: number) => warnings.filter((a) => startsAt(a, now) != null).length;
export const inOrange = ({ warnings }: WarningGroup) => warnings.filter((a) => canadaColor(a) === "Orange").length;

const LEVELS = { red: 2, orange: 1, none: 0 } as const;
const LIKE: Record<string, string> = { "Extreme Cold Warning": "Extreme Heat Warning", "Wind Chill Warning": "Extreme Heat Warning", "Tropical Storm Warning": "High Wind Warning" };
/** Kinds that count as much as another: an order comes right after a storm surge, cold beside heat, and a tropical storm beside other high wind. */
const likeRank = (a: WeatherAlert) => (isOrder(a) ? baseRank("Storm Surge Warning") - 1 : LIKE[a.event] ? baseRank(LIKE[a.event]!) : 0);
const dangers = new WeakMap<WeatherAlert, number>();
/**
 * First what to act on right away, then the kind's rank. The kind's own and not the alert's, as the map's alerts come
 * without what adds to that; Canada's goes by its color.
 */
function dangerOf(a: WeatherAlert): number {
  let danger = dangers.get(a);
  if (danger == null) dangers.set(a, (danger = 1000 * LEVELS[slabLevel(a) ?? (isOrder(a) ? "orange" : "none")] + Math.max(isUs(a) ? baseRank(a.event) : a.rank, likeRank(a))));
  return danger;
}
const worseFirst = (x: WeatherAlert, y: WeatherAlert) => dangerOf(y) - dangerOf(x);
/** Kinds that weigh the same, in the weather service's own order, but for an earthquake: it leaves no time, so it comes before what lasts for hours. One that isn't here comes after these. */
const ORDER = [
  "Shelter In Place Warning", "Civil Danger Warning", "Nuclear Power Plant Warning", "Radiological Hazard Warning", "Hazardous Materials Warning", "Fire Warning", "Civil Emergency Message", "Law Enforcement Warning", "Local Area Emergency", "911 Telephone Outage",
  "Extreme Heat Warning", "Excessive Heat Warning", "Extreme Cold Warning", "Wind Chill Warning",
  "High Wind Warning", "Tropical Storm Warning",
  "Earthquake Warning", "Lake Effect Snow Warning", "Avalanche Warning", "Volcano Warning", "Ashfall Warning", "Blowing Dust Warning", "Coastal Flood Warning", "Lakeshore Flood Warning", "High Surf Warning", "Freeze Warning", "Hard Freeze Warning",
  "Hurricane Force Wind Warning", "Heavy Freezing Spray Warning", "Storm Warning", "Gale Warning", "Hazardous Seas Warning",
];
const orderOf = ({ event }: WarningGroup) => (ORDER.indexOf(event) + 1 || Infinity);

/** Warnings by their kind, the most dangerous kind first, and in each kind the most dangerous one. */
export function inGroups(warnings: readonly WeatherAlert[]): WarningGroup[] {
  const groups = new Map<string, WarningGroup>();
  for (const a of [...warnings].sort(worseFirst)) {
    const group = groups.get(a.event);
    if (group) group.warnings.push(a);
    else groups.set(a.event, { event: a.event, warnings: [a], sea: atSea(a) });
  }
  return [...groups.values()].sort((x, y) => worseFirst(x.warnings[0]!, y.warnings[0]!) || orderOf(x) - orderOf(y) || x.event.localeCompare(y.event));
}

/** None of a storm's, and still nothing to look for under forty of those: a tsunami, an order to leave, an emergency like a dam that breaks. */
const isUrgent = (a: WeatherAlert) => a.event === "Tsunami Warning" || a.event === "Evacuation Immediate" || slabLevel(a) === "red";

const outlines = new WeakMap<PolygonalGeometry, string>();
/** Two alerts for the same areas get the same words, in whatever order those come and whichever corner each begins at (the last point is the first again): how many corners each has, and their sums. */
function outlineOf(g: PolygonalGeometry): string {
  let words = outlines.get(g);
  if (words == null) {
    words = (g.type === "Polygon" ? [g.coordinates] : g.coordinates)
      .map(([ring = []]) => ring.slice(1))
      .map((ring) => `${ring.length} ${ring.reduce((sum, p) => sum + p[0]!, 0).toFixed(1)} ${ring.reduce((sum, p) => sum + p[1]!, 0).toFixed(1)}`)
      .sort()
      .join();
    outlines.set(g, words);
  }
  return words;
}

/** What was sent ahead of time says when it begins. The others hold since they were sent. */
const beginsAt = (a: WeatherAlert) => Date.parse(a.onset ?? a.sent);

/** How grave a message says that it is, by its own tags. */
const gravity = ({ tags }: WeatherAlert) => (tags.some((tag) => tag.endsWith("EMERGENCY")) ? 3 : tags.includes("PDS") || tags.includes("DESTRUCTIVE") ? 2 : tags.includes("CONSIDERABLE") ? 1 : 0);

/** One row for warnings whose times touch: the gravest message, or else the newest, from when the first of them begins to when the last one ends. */
function asOne(run: readonly WeatherAlert[]): WeatherAlert {
  if (run.length < 2) return run[0]!;
  const [first] = run;
  const kept = run.reduce((a, b) => ((gravity(b) - gravity(a) || Date.parse(b.sent) - Date.parse(a.sent)) > 0 ? b : a));
  const { ends, expires } = run.reduce((a, b) => (endsAt(b) > endsAt(a) ? b : a));
  return { ...kept, onset: first!.onset, ends, expires };
}

/** On land two of a kind for one county can be two things: two orders to leave, two rivers. And so can what calls for haste at sea. */
const canFold = (a: WeatherAlert) => atSea(a) && !!a.geometry && !isOrder(a) && !slabLevel(a);

/**
 * Some offices, Alaska's most of all, leave a message standing when they send the next one for the same waters: five gale
 * warnings for one bay. There the same kind for the same areas, at times that touch, is one here. Every other alert stays
 * by itself.
 */
export function folded(alerts: readonly WeatherAlert[]): WeatherAlert[] {
  const same = new Map<string, WeatherAlert[]>();
  for (const a of alerts) {
    const key = canFold(a) ? `${a.event} ${outlineOf(a.geometry!)}` : a.id;
    const those = same.get(key);
    if (those) those.push(a);
    else same.set(key, [a]);
  }
  return [...same.values()].flatMap((those) => {
    if (those.length < 2) return those;
    const rows: WeatherAlert[] = [];
    let run: WeatherAlert[] = [];
    let end = -Infinity;
    for (const a of those.sort((x, y) => beginsAt(x) - beginsAt(y) || 0)) {
      // One with a time that can't be read stays by itself.
      if (run.length && !(beginsAt(a) <= end)) {
        rows.push(asOne(run));
        run = [];
        end = -Infinity;
      }
      run.push(a);
      end = Math.max(end, endsAt(a));
    }
    return [...rows, asOne(run)];
  });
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

/** Where an outline ends in each direction. */
const edges = (g: PolygonalGeometry) => {
  const points = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap(([ring = []]) => ring);
  return [0, 1].flatMap((i) => [Math.min(...points.map((p) => p[i]!)), Math.max(...points.map((p) => p[i]!))]);
};
/** Whether one is the copy of the other that the archive has, which stands in for the weather service's list and gives its warnings ids of its own. */
const copyOf = (a: WeatherAlert, b: WeatherAlert) => {
  if (!b.id.startsWith("iem-") || a.event !== b.event || !a.geometry || !b.geometry) return false;
  const at = edges(b.geometry);
  return edges(a.geometry).every((edge, i) => Math.abs(edge - at[i]!) < 0.02);
};

export interface Everything {
  /** With a square of their own, in their order. */
  squares: WeatherAlert[];
  /** Whether a storm's warning is among them: else the storms' list may have its "none". */
  storms: boolean;
  /** Under them. */
  groups: WarningGroup[];
  /** How many warnings those are. */
  others: number;
  also: { watches: number; advisories: number; statements: number; notices: number };
  /** Of the hazard map's list, which has every kind but the storms'. */
  known: Known;
  /** Another list has a storm's warning that the storms' own hasn't yet, and can't say is over. */
  behind: boolean;
  /** Every warning in effect: null when somebody could be missing one. */
  count: number | null;
}

/** What Radar's warnings are, in the words of use-radar-data. */
type Lists = Pick<RadarData["alerts"], "national" | "warnings" | "holding" | "noOutline" | "lacking" | "canada" | "listed" | "isOver" | "list">;

/** Every official warning in effect in the US, and in Canada where that is in reach. */
export function everything({ national, warnings, holding, noOutline, lacking, canada, listed, isOver, list }: Lists, now: number): Everything {
  const known = knownOf(list, now);
  const country = [...holding, ...noOutline];
  const have = new Set(country.map((a) => a.id));
  // At first only the part near the place is here: enough for a storm that's there, not to speak of the other kinds.
  const map = listed.filter((a) => isUs(a) && !have.has(a.id) && (known !== "loading" || isStorm(a)) && !(isOver ? isOver(a) : isStorm(a) && country.some((b) => copyOf(a, b))));
  const behind = !!national.data && (holding.some((a) => !warnings.includes(a)) || map.some((a) => inNationalList(a) && a.event.endsWith("Warning")));
  const squares = [...country.filter(isStorm), ...map.filter(isStorm), ...(canada?.storms ?? [])].sort(byDangerThenEnd);
  const storms = squares.length > 0;
  const seen = new Set(squares.map((a) => a.id));
  const rest = [...country, ...map, ...(canada?.alerts ?? [])].filter((a) => !seen.has(a.id) && !!seen.add(a.id));
  const urgent: WeatherAlert[] = [];
  const others: WeatherAlert[] = [];
  const also = { watches: 0, advisories: 0, statements: 0, notices: 0 };
  for (const a of folded(rest)) {
    const as = toldAs(a);
    if (as === "warnings") (isUrgent(a) ? urgent : others).push(a);
    else if (as) also[as]++;
  }
  // Right after the tornadoes and the extreme wind. The storms keep their own order.
  squares.splice(Math.max(-1, ...squares.map((a, i) => (toCover(a) ? i : -1))) + 1, 0, ...urgent.sort((x, y) => worseFirst(x, y) || byDangerThenEnd(x, y)));
  // An archive that stands in, a message that nobody can read, an old list: each may lack some.
  const whole = isOver && known === "whole" && !behind && !(lacking && !noOutline.length) && canada?.known !== false;
  return { squares, storms, groups: inGroups(others), others: others.length, also, known, behind, count: whole ? squares.length + others.length : null };
}
