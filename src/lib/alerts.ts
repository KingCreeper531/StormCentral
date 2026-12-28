/**
 * NWS CAP alert normalisation: hazard colours (NWS standard), impact tags
 * (PDS / emergency / observed / destructive) and a severity rank used for
 * sorting and z-ordering polygons.
 */
import { isPast, ownTime, trueNow, trueTime } from "./feeds/true-time";
import { endsAt, eventLine, NEVER_ENDS, NO_END, floodLevel } from "./alerting/told";
import type { AlertsResponse, WeatherAlert } from "./api/types";
import type { HazardsResponse } from "./feeds/hazards";
import { geometryContains, haversineKm, outlinesTouch, type LatLon, type PolygonalGeometry } from "./geo";
import { parseEventMotion } from "./science/storm-motion";
import { US_STATES } from "./us-states";
import { knownAt } from "./warnings-age";

/**
 * NWS hazard map colours (weather.gov's watch/warning/advisory legend) for
 * every product the WWA map can carry. Unlisted events fall back by type.
 */
export const HAZARD_COLORS: Record<string, string> = {
  "Tsunami Warning": "#fd6347",
  "Tornado Warning": "#ff0000",
  "Extreme Wind Warning": "#ff8c00",
  "Severe Thunderstorm Warning": "#ffa500",
  "Flash Flood Warning": "#8b0000",
  "Flash Flood Statement": "#8b0000",
  "Severe Weather Statement": "#00ffff",
  "Shelter In Place Warning": "#fa8072",
  "Evacuation Immediate": "#7fff00",
  "Civil Danger Warning": "#ffb6c1",
  "Nuclear Power Plant Warning": "#4b0082",
  "Radiological Hazard Warning": "#4b0082",
  "Hazardous Materials Warning": "#4b0082",
  "Fire Warning": "#a0522d",
  "Civil Emergency Message": "#ffb6c1",
  "Law Enforcement Warning": "#c0c0c0",
  "Storm Surge Warning": "#b524f7",
  "Hurricane Force Wind Warning": "#cd5c5c",
  "Hurricane Warning": "#dc143c",
  "Typhoon Warning": "#dc143c",
  "Special Marine Warning": "#ffa500",
  "Blizzard Warning": "#ff4500",
  "Snow Squall Warning": "#c71585",
  "Ice Storm Warning": "#8b008b",
  "Heavy Freezing Spray Warning": "#00bfff",
  "Winter Storm Warning": "#ff69b4",
  "Lake Effect Snow Warning": "#008b8b",
  "Dust Storm Warning": "#ffe4c4",
  "Blowing Dust Warning": "#ffe4c4",
  "High Wind Warning": "#daa520",
  "Tropical Storm Warning": "#b22222",
  "Storm Warning": "#9400d3",
  "Tsunami Advisory": "#d2691e",
  "Tsunami Watch": "#ff00ff",
  "Avalanche Warning": "#1e90ff",
  "Earthquake Warning": "#8b4513",
  "Volcano Warning": "#2f4f4f",
  "Ashfall Warning": "#a9a9a9",
  "Flood Warning": "#00ff00",
  "Coastal Flood Warning": "#228b22",
  "Lakeshore Flood Warning": "#228b22",
  "Ashfall Advisory": "#696969",
  "High Surf Warning": "#228b22",
  "Extreme Heat Warning": "#c71585",
  "Excessive Heat Warning": "#c71585",
  "Tornado Watch": "#ffff00",
  "Severe Thunderstorm Watch": "#db7093",
  "Flash Flood Watch": "#2e8b57",
  "Gale Warning": "#dda0dd",
  "Flood Statement": "#00ff00",
  "Extreme Cold Warning": "#0000ff",
  "Wind Chill Warning": "#b0c4de",
  "Freeze Warning": "#483d8b",
  "Hard Freeze Warning": "#9400d3",
  "Red Flag Warning": "#ff1493",
  "Storm Surge Watch": "#db7ff7",
  "Hurricane Watch": "#ff00ff",
  "Hurricane Force Wind Watch": "#9932cc",
  "Typhoon Watch": "#ff00ff",
  "Tropical Storm Watch": "#f08080",
  "Storm Watch": "#ffe4b5",
  "Hurricane Local Statement": "#ffe4b5",
  "Typhoon Local Statement": "#ffe4b5",
  "Tropical Cyclone Local Statement": "#ffe4b5",
  "Winter Weather Advisory": "#7b68ee",
  "Avalanche Advisory": "#cd853f",
  "Cold Weather Advisory": "#afeeee",
  "Wind Chill Advisory": "#afeeee",
  "Heat Advisory": "#ff7f50",
  "Flood Advisory": "#00ff7f",
  "Coastal Flood Advisory": "#7cfc00",
  "Lakeshore Flood Advisory": "#7cfc00",
  "High Surf Advisory": "#ba55d3",
  "Heavy Freezing Spray Watch": "#bc8f8f",
  "Dense Fog Advisory": "#708090",
  "Dense Smoke Advisory": "#f0e68c",
  "Small Craft Advisory": "#d8bfd8",
  "Brisk Wind Advisory": "#d8bfd8",
  "Hazardous Seas Warning": "#d8bfd8",
  "Dust Advisory": "#bdb76b",
  "Blowing Dust Advisory": "#bdb76b",
  "Lake Wind Advisory": "#d2b48c",
  "Wind Advisory": "#d2b48c",
  "Frost Advisory": "#6495ed",
  "Freezing Fog Advisory": "#008080",
  "Freezing Spray Advisory": "#00bfff",
  "Low Water Advisory": "#a52a2a",
  "Local Area Emergency": "#c0c0c0",
  "Winter Storm Watch": "#4682b4",
  "Rip Current Statement": "#40e0d0",
  "Beach Hazards Statement": "#40e0d0",
  "Gale Watch": "#ffc0cb",
  "Avalanche Watch": "#f4a460",
  "Hazardous Seas Watch": "#483d8b",
  "Flood Watch": "#2e8b57",
  "Coastal Flood Watch": "#66cdaa",
  "Lakeshore Flood Watch": "#66cdaa",
  "High Wind Watch": "#b8860b",
  "Extreme Heat Watch": "#800000",
  "Excessive Heat Watch": "#800000",
  "Extreme Cold Watch": "#5f9ea0",
  "Wind Chill Watch": "#5f9ea0",
  "Freeze Watch": "#00ffff",
  "Hard Freeze Watch": "#4169e1",
  "Fire Weather Watch": "#ffdead",
  "Extreme Fire Danger": "#e9967a",
  "911 Telephone Outage": "#c0c0c0",
  "Coastal Flood Statement": "#6b8e23",
  "Lakeshore Flood Statement": "#6b8e23",
  "Special Weather Statement": "#ffe4b5",
  "Marine Weather Statement": "#ffdab9",
  "Air Quality Alert": "#808080",
  "Air Stagnation Advisory": "#808080",
  "Hazardous Weather Outlook": "#eee8aa",
  "Hydrologic Outlook": "#90ee90",
  "Short Term Forecast": "#98fb98",
  "Child Abduction Emergency": "#ffffff",
  "Blue Alert": "#ffffff",
  // SPC / WPC mesoscale discussions (SPC draws MDs in blue, WPC MPDs in green).
  "Mesoscale Discussion": "#2f6bff",
  "Mesoscale Precipitation Discussion": "#22a34a",
};

/**
 * What kind of product an alert is, for filtering the map. Marine-zone
 * products get their own group so a coast full of small craft advisories
 * can be hidden without losing the advisories over land.
 */
export const ALERT_CATEGORIES = ["warning", "watch", "advisory", "statement", "marine", "discussion"] as const;
export type AlertCategory = (typeof ALERT_CATEGORIES)[number];

const MARINE_EVENTS = new Set([
  "Small Craft Advisory",
  "Gale Warning",
  "Gale Watch",
  "Storm Warning",
  "Storm Watch",
  "Hurricane Force Wind Warning",
  "Hurricane Force Wind Watch",
  "Hazardous Seas Warning",
  "Hazardous Seas Watch",
  "Brisk Wind Advisory",
  "Heavy Freezing Spray Warning",
  "Heavy Freezing Spray Watch",
  "Freezing Spray Advisory",
  "Marine Weather Statement",
  "Low Water Advisory",
]);

export function alertCategory(event: string): AlertCategory {
  if (/Discussion$/.test(event)) return "discussion";
  if (MARINE_EVENTS.has(event)) return "marine";
  if (/Warning$|Emergency$|Evacuation Immediate/.test(event)) return "warning";
  if (/Watch$/.test(event)) return "watch";
  if (/Advisory$|Air Quality Alert|Extreme Fire Danger/.test(event)) return "advisory";
  return isUnknownDanger(event) ? "warning" : "statement";
}

/** Not one of danger, whatever else its name says ("PRACTICE/DEMO WARNING"). */
const PRACTICE = /\b(?:tests?|practice|demo|exercise|drill)\b/i;
const squashed = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Every name of the weather service's own list (api.weather.gov/alerts/types), by its letters alone. */
let names: Map<string, string> | undefined;
const knownNames = () => (names ??= new Map([...Object.keys(HAZARD_COLORS), "Administrative Message", "Test"].map((name) => [squashed(name), name])));

/**
 * A warning or an emergency by a name nobody here knows ("Dam Break Emergency"): shown as one to act on (`slabLevel` in
 * warning-advice.ts), never as a quiet row. Too red is the better mistake. On Android `AlertReader.unknownDanger`.
 */
export const isUnknownDanger = (event: string): boolean => /warning|emergency/i.test(event) && !PRACTICE.test(event) && !knownNames().has(squashed(event));

/** An event's place in the weather service's own order, for two of one rank: a storm warning comes before a gale warning. An unknown name's is last. */
export const officialOrder = (event: string): number => [...Object.keys(HAZARD_COLORS), event].indexOf(event);

/** Fallback colour by category for events missing from HAZARD_COLORS (and other countries' products). */
export const CATEGORY_COLORS: Record<AlertCategory, string> = {
  warning: "#e5484d",
  watch: "#f5c518",
  advisory: "#a78bfa",
  statement: "#ffe4b5",
  marine: "#d8bfd8",
  discussion: "#2f6bff",
};

export const hazardColor = (event: string) => HAZARD_COLORS[event] ?? CATEGORY_COLORS[alertCategory(event)];

/**
 * Display labels for the impact tags `normalizeAlert` emits as NWS constants
 * (kept as constants in data so tests and logic can match on them).
 */
export const TAG_LABEL: Record<string, string> = {
  PDS: "PDS",
  OBSERVED: "Tornado observed",
  "TORNADO POSSIBLE": "Tornado possible",
  CONSIDERABLE: "Considerable",
  DESTRUCTIVE: "Destructive",
  "TORNADO EMERGENCY": "Tornado emergency",
  "FLASH FLOOD EMERGENCY": "Flash flood emergency",
};

export const tagLabel = (tag: string) => TAG_LABEL[tag] ?? tag;

/** The name an alert goes by, in English: an emergency by that name, though it's sent as a warning. On Android `WarningText.event`. */
export function calledEvent(a: Pick<WeatherAlert, "event" | "tags">): string {
  if (a.tags.includes("TORNADO EMERGENCY")) return "Tornado Emergency";
  return a.tags.includes("FLASH FLOOD EMERGENCY") && /flood/i.test(a.event) ? "Flash Flood Emergency" : a.event;
}

/** Storm-based (polygon) products worth drawing on the national map. */
export const POLYGON_EVENTS = [
  "Tornado Warning",
  "Severe Thunderstorm Warning",
  "Flash Flood Warning",
  "Extreme Wind Warning",
  "Snow Squall Warning",
  "Special Marine Warning",
  "Dust Storm Warning",
  "Special Weather Statement",
] as const;

/** Whether an alert is of those the national list has, all of them: one that isn't in it is over. */
export const inNationalList = (a: Pick<WeatherAlert, "event" | "geometry">): boolean => !!a.geometry && (POLYGON_EVENTS as readonly string[]).includes(a.event);

/**
 * "KOUN.TO.W.0045": the event's number, by which two copies of a warning that are out at the same time are known. Without
 * the year, which is part of the number: around New Year one copy can say when the warning began and the other not, and a
 * storm-based warning is long over before its number comes again. (What is remembered for longer has it: alerting/told.ts.)
 */
export const eventNumber = (a: Pick<WeatherAlert, "vtec">): string | null => /^\/O\.[A-Z]{3}\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.(?!0000)\d{4})\./.exec(a.vtec ?? "")?.[1] ?? null;

/** Whether two are one warning. Just after New Year an office can have two with the same number, last year's and this year's: those are apart. */
export const sameWarning = (a: WeatherAlert, b: WeatherAlert): boolean => {
  if (a.id === b.id) return true;
  const number = eventNumber(a);
  return !!number && number === eventNumber(b) && (!a.geometry || !b.geometry || outlinesTouch(a.geometry, b.geometry));
};

const fromArchive = (a: Pick<WeatherAlert, "id">) => a.id.startsWith("iem-");
/**
 * Lists put together, without the second copy of a warning that one has from the weather service and the other from the
 * archive that stands in for it (feeds/archive-list.ts), which gives it an id of its own. The archive's only stays when
 * it is of a later message; its times are in whole minutes.
 */
export function withoutCopies(alerts: readonly WeatherAlert[]): readonly WeatherAlert[] {
  if (!alerts.some(fromArchive)) return alerts;
  const own = alerts.filter((a) => !fromArchive(a)).map((a) => [eventNumber(a), a] as const);
  const gone = new Set<WeatherAlert>();
  for (const a of alerts.filter(fromArchive)) {
    const number = eventNumber(a);
    for (const [n, mine] of own) if (number && n === number && sameWarning(mine, a)) gone.add(Date.parse(a.sent) - Date.parse(mine.sent) < 60_000 ? a : mine);
  }
  return alerts.filter((a) => !gone.has(a));
}

const BASE_RANK: Record<string, number> = {
  "Tornado Warning": 90,
  "Extreme Wind Warning": 85,
  "Flash Flood Warning": 70,
  "Severe Thunderstorm Warning": 65,
  "Hurricane Warning": 80,
  "Typhoon Warning": 80, // the same storm at Guam, Saipan and west of 180°
  "Storm Surge Warning": 78,
  "Snow Squall Warning": 60,
  "Blizzard Warning": 58,
  "Tornado Watch": 55,
  "Severe Thunderstorm Watch": 50,
  "Special Marine Warning": 45,
  "Dust Storm Warning": 45,
  "Ice Storm Warning": 44,
  "Winter Storm Warning": 42,
  "Extreme Heat Warning": 40,
  "Excessive Heat Warning": 40,
  "Flood Warning": 38,
  "High Wind Warning": 36,
  "Red Flag Warning": 34,
  "Special Weather Statement": 20,
  "Tsunami Warning": 88,
  "Mesoscale Discussion": 30,
  "Mesoscale Precipitation Discussion": 26,
};

/** Rank for events without their own: warnings over watches over advisories. */
const CATEGORY_RANK: Record<AlertCategory, number> = { warning: 32, watch: 24, advisory: 14, statement: 8, marine: 6, discussion: 28 };

/** A river's flood, by floodLevel: the worst first, and a major one before every watch. */
const FLOOD_RANK = [0, 2, 28] as const;

/**
 * The watches that the weather service itself puts below every advisory (weather.gov/help-map, 82 to 96 of its 111). Here
 * that holds while one begins more than half a day from now; one that is near or runs stands above them, and those for
 * tornadoes, thunderstorms, flash floods and tropical storms always do. (What a list has no room for, `moreWords` names.)
 */
const LATER = /^(?:Winter Storm|Avalanche|(?:Coastal |Lakeshore )?Flood|High Wind|(?:Extreme|Excessive) Heat|Extreme Cold|Wind Chill|(?:Hard )?Freeze|Fire Weather|Gale|Hazardous Seas|Heavy Freezing Spray) Watch$/;
const LATER_MS = 12 * 3_600_000;

export const baseRank = (event: string) => BASE_RANK[event] ?? CATEGORY_RANK[alertCategory(event)];

export const SEVERITY_RANK: Record<string, number> = { Extreme: 30, Severe: 20, Moderate: 10, Minor: 5 };

interface RawAlertFeature {
  id?: string;
  geometry: PolygonalGeometry | { type: string } | null;
  properties: {
    id: string;
    event: string;
    headline?: string | null;
    severity?: string;
    urgency?: string;
    certainty?: string;
    sent: string;
    effective: string;
    onset?: string | null;
    expires: string;
    ends?: string | null;
    areaDesc?: string;
    /** The codes of its counties ("WVC039") or forecast zones ("MNZ083"). */
    geocode?: { UGC?: string[] } | null;
    /** Those counties and zones as addresses (".../zones/county/WVC039"): of three kinds, whose codes can be the same. */
    affectedZones?: string[];
    senderName?: string;
    description?: string | null;
    instruction?: string | null;
    messageType?: string;
    /** Only when asked for by id: the message that updated or cancelled this one, and when. */
    replacedBy?: string;
    replacedAt?: string;
    references?: { identifier?: string; sent?: string }[] | null;
    parameters?: Record<string, string[] | undefined>;
  };
}

/* ---------- Reading a message, whatever has become of its fields ---------- */

/**
 * Storms' kinds, and the watches and long dangers that count most, by the weather service's own code ("TOW"), which is
 * that of the event line too ("TO.W"), and by the older one of weather radios.
 */
const CODES: Record<string, string> = Object.fromEntries(
  "TOW,TOR:Tornado Warning;TOA:Tornado Watch;SVW,SVR:Severe Thunderstorm Warning;SVA:Severe Thunderstorm Watch;FFW:Flash Flood Warning;FAW,FLW:Flood Warning;EWW:Extreme Wind Warning;SQW:Snow Squall Warning;MAW,SMW:Special Marine Warning;DSW:Dust Storm Warning;HUW:Hurricane Warning;TYW:Typhoon Warning;SSW:Storm Surge Warning;TSW:Tsunami Warning;SPS:Special Weather Statement"
    .split(";")
    .flatMap((x) => x.split(":")[0]!.split(",").map((code) => [code, x.split(":")[1]!])),
);

export const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
/** A list of words; one word alone counts as a list of one. */
const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export const fields = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** A time that says its zone. One without would be read by this device's own. */
export const zoned = (v: unknown): string | undefined => (typeof v === "string" && /T.*(?:Z|[+-]\d\d:?\d\d)$/i.test(v) && Number.isFinite(Date.parse(v)) ? v : undefined);

/** When the event line says it begins and ends, always in UTC ("261223T2015Z"); "000000T0000Z" is none. */
function lineTimes(line: string | undefined): { begins?: string; ends?: string } {
  const [begins, ends] = (/\.(\d{6}T\d{4}Z)-(\d{6}T\d{4}Z)/.exec(line ?? "") ?? []).slice(1).map((v) => zoned(v.replace(/^(\d\d)(\d\d)(\d\d)T(\d\d)(\d\d)Z$/, "20$1-$2-$3T$4:$5:00Z")));
  return { begins, ends };
}

/** The name it goes by here. One that isn't on the list: the most serious kind that its words, its codes or its headline name, or else as sent. */
function eventName(p: Record<string, unknown>, params: Record<string, string[]>, line: string | undefined): string | undefined {
  const sent = text(p.event)?.trim();
  const known = sent && knownNames().get(squashed(sent));
  if (known || (sent && PRACTICE.test(sent))) return known ?? sent;
  const coded = [...Object.values(fields(p.eventCode)).flatMap(texts), (/^\/[A-Z]\.[A-Z]{3}\.[A-Z]{4}\.([A-Z]{2}\.[A-Z])\./.exec(line ?? "")?.[1] ?? "").replace(".", "")].flatMap((code) => CODES[code] ?? []);
  const headline = /^(?:the )?(.+?) (?:issued|remains|has been|is|was)\b/i.exec(text(p.headline)?.trim() ?? "")?.[1]?.trim();
  const named = [sent, headline, sent ? undefined : params.NWSheadline?.[0]].flatMap((words) => {
    const letters = squashed(words ?? "");
    const within = letters ? [...knownNames()].filter(([name]) => name !== "test" && letters.includes(name)) : [];
    // "Winter Storm Warning" has "Storm Warning" in it, which is one at sea.
    return within.filter(([name]) => !within.some(([longer]) => longer !== name && longer.includes(name))).map(([, name]) => name);
  });
  const best = [...coded, ...named].sort((a, b) => baseRank(b) - baseRank(a))[0];
  // "Flood Watch, now a Warning": the watch in it isn't all it says. Nor is "Thunderstorm Warning" the "Storm Warning" at sea.
  if (sent && isUnknownDanger(sent) && !(best && alertCategory(best) === "warning")) return sent;
  return best ?? (sent || headline || undefined);
}

/** Its outline, or null for one that can't be drawn: of several areas, those that can. */
export function outline(v: unknown): PolygonalGeometry | null {
  const g = v as { type?: string; coordinates?: unknown } | null | undefined;
  const drawn = (rings: unknown) => Array.isArray(rings) && rings.length > 0 && rings.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every((at) => Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1])));
  if (g?.type === "Polygon") return drawn(g.coordinates) ? (g as PolygonalGeometry) : null;
  if (g?.type !== "MultiPolygon" || !Array.isArray(g.coordinates)) return null;
  const coordinates = g.coordinates.filter(drawn);
  return !coordinates.length ? null : coordinates.length === g.coordinates.length ? (g as PolygonalGeometry) : { type: "MultiPolygon", coordinates };
}

/** Its id, also from the address it's found at. */
export function messageId(f: unknown): string | undefined {
  const p = fields(fields(f).properties);
  return text(p.id) || [fields(f).id, p["@id"]].map((v) => text(v)?.split("/").pop()).find(Boolean);
}

/** The counties and zones it's for, as addresses, for one that has only their codes. */
const zonesOf = (codes: readonly string[], event: string) =>
  codes.flatMap((code) => (/^[A-Z]{2}[CZ]\d{3}$/.test(code) ? `https://api.weather.gov/zones/${code[2] === "C" ? "county" : /^(?:Red Flag|Fire Weather|Extreme Fire)/.test(event) ? "fire" : "forecast"}/${code}` : []));

/**
 * A message of the weather service with every field as the rest of the app expects it. What is missing, empty or of
 * another kind comes from whatever else in the message says the same: a warning is shown with what's left. Null only when
 * nothing says what it is. The page, the push and the hazard map all read through this. On Android `AlertReader`; both
 * are held to the same answers by alerting/reader-checks.json: change them together.
 */
export function readable(f: unknown): RawAlertFeature | null {
  const raw = fields(f);
  const p = fields(raw.properties);
  const params = Object.fromEntries(Object.entries(fields(p.parameters)).map(([k, v]) => [k, texts(v)]));
  const line = eventLine(params.VTEC);
  const event = eventName(p, params, line);
  if (!event) return null;
  const at = lineTimes(line);
  const references = (Array.isArray(p.references) ? p.references : []).map((r) => ({ identifier: text(fields(r).identifier), sent: zoned(fields(r).sent) }));
  // Without either of its own: when it was made, or what it updates.
  const sent = zoned(p.sent) ?? zoned(p.effective) ?? at.begins ?? references.flatMap((r) => r.sent ?? []).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? "";
  const said = zoned(p.ends) ?? zoned(params.eventEndingTime?.[0]) ?? null;
  // The event line of a hurricane warning says that it has no end. Should an end be sent all the same, it's the message's.
  const never = NEVER_ENDS.test(event) && NO_END.test(line ?? "");
  const ends = never ? null : (said ?? at.ends ?? null);
  // An end that is there and can't be read: the time the message runs out isn't it, and nothing says that it's over.
  const endless = !ends && !never && !!p.ends;
  const codes = texts(fields(p.geocode).UGC);
  const zones = texts(p.affectedZones).filter((z) => /\/zones\/\w+\/\w+$/.test(z));
  const headline = text(p.headline) ?? null;
  const id = messageId(f);
  return {
    ...(text(raw.id) && { id: raw.id as string }),
    geometry: outline(raw.geometry),
    properties: {
      id: id ?? `${event}-${sent}-${line ?? (text(p.areaDesc) ?? codes.join())}`,
      event,
      headline,
      severity: text(p.severity),
      urgency: text(p.urgency),
      certainty: text(p.certainty),
      sent,
      effective: zoned(p.effective) ?? sent,
      onset: zoned(p.onset) ?? null,
      expires: endless ? "" : (zoned(p.expires) ?? said ?? ends ?? ""),
      ends,
      areaDesc: text(p.areaDesc),
      geocode: { UGC: codes.length ? codes : zones.map((z) => z.split("/").pop()!) },
      affectedZones: zones.length ? zones : zonesOf(codes, event),
      senderName: text(p.senderName),
      description: text(p.description) ?? null,
      instruction: text(p.instruction) ?? null,
      messageType: text(p.messageType) ? (/^cancel/i.test(p.messageType as string) ? "Cancel" : (p.messageType as string)) : /^\/[A-Z]\.(?:CAN|EXP|UPG)\./.test(line ?? "") || /\bhas been cancell?ed\b/i.test(headline ?? "") ? "Cancel" : undefined,
      replacedBy: text(p.replacedBy),
      replacedAt: text(p.replacedAt),
      references,
      parameters: params,
    },
  };
}

const first = (p: Record<string, string[] | undefined> | undefined, k: string) => p?.[k]?.[0];

/** The hail tag in inches ("Up to .75" → "0.75"); warnings without hail say "0.00". */
function hailTag(v: string | undefined): string | undefined {
  const inches = Number(/\d*\.?\d+/.exec(v ?? "")?.[0]);
  return inches > 0 ? inches.toFixed(2) : undefined;
}
/** The wind tag as sent ("60 MPH", "34 knots"), unless it's zero. */
const windTag = (v: string | undefined) => (v && /[1-9]/.test(v) ? v : undefined);

/**
 * What can be one: the 1,182 from 1999 to December 2026 in Iowa State University's list were all tornado or flash flood
 * warnings. Any other alert that has the words speaks of another's ("hit in the tornado emergency yesterday").
 */
const CAN_BE = { tornado: /^(?:Tornado (?:Warning|Emergency)|Severe Weather Statement)$/, flood: /^Flash Flood (?:Warning|Statement|Emergency)$/ };
/** Looked for first, in the text as sent: most have none of it, and the whole country's list is long. */
const WORDS = /(?:torna[dg]o|flood|an|public)\s+(?:warning\s+)?emergenc|emergency\s+flooding/i;
const EMERGENCY = /\b(TORNA[DG]O|FLOOD)(?: WARNING)? EMERGENC(?:Y|IES)\b/g;
/** What stands before one that isn't there, or not any more: "may need a Flash Flood Emergency", "this is no longer a". */
const NOT_BEFORE = /\b(?:NEED A|FOLLOWED BY A|UPGRADE TO A|POTENTIAL FOR A|REPLACES THE|NO LONGER (?:IN |UNDER )?(?:AN?|THE)|(?:IS|WAS) NOT (?:YET )?(?:AN?|THE)) (?:FLASH )?$/;
/** And after it: "may be issued". */
const NOT_AFTER = /^(?: (?:MAY|WILL|MIGHT|COULD|WOULD) (?:BE (?:ISSUED|NECESSARY|NEEDED|DECLARED)|FOLLOW)| TO FOLLOW)\b/;
/** That it's over, said of the emergency itself: right after it, or after its own place, "for Kerr County has expired". Farther on that's said of a watch, of the rain or of another place, and in doubt it stands. */
const ENDED = /^(?: CANCELL?ED\b|(?: SITUATION)?(?: FOR (?:THE )?(?:(?! THE | - |\b(?:TORNADO|STORM|WARNING|WATCH|ADVISORY|STATEMENT|EMERG|CONTINUE|REMAIN|UNTIL|WHE|RAIN|FLOOD|WATER|(?:BUT|IS|WAS|HAS|WILL)\b))[^\d.:;]){1,120})?,? (?:HAS|WAS|IS)(?: NOW| ALSO| BEEN)* (?:ENDED|EXPIRED|CANCELL?ED|DOWNGRADED|ALLOWED TO EXPIRE|NO LONGER IN EFFECT|OVER(?=$|\.(?!\.)|,| BUT | FOR ))\b)(?!(?:(?!WARNING|WATCH|ADVISORY|STATEMENT).){0,200}\b(?:ONLY|EXCEPT|(?:BUT|AND|IT|EMERGENCY) (?:IT )?(?:STILL )?(?:CONTINUES|REMAINS|(?:IS|HAS BEEN) (?:STILL|EXTENDED|EXPANDED))))/;
/** "For a flood emergency call 911." But "This is a FLASH FLOOD EMERGENCY, call 911" is one. */
const ANY = /(?:^|\. )(?:FOR|IN) AN? (?:FLASH )?$/;
const CALL = /^,? (?:PLEASE )?(?:CALL|DIAL)\b/;
/** Whether a mention with this before and after it says that there is one. */
const isOn = (before: string, after: string) => !NOT_BEFORE.test(before) && !NOT_AFTER.test(after) && !ENDED.test(after) && !(ANY.test(before) && CALL.test(after));
/** A flash flood warning's own words for it, mostly where a dam fails. */
const PLAIN_EMERGENCY = /\b(?:THIS IS AN EMERGENCY|EMERGENCY FLOODING CONDITIONS|PUBLIC EMERGENCY)\b/;
/** How an office declares one, mostly with the tag. */
const announced = (kind: string) => new RegExp(`\\bTHIS IS AN? ${kind} EMERGENCY\\b|(?:^\\W*|\\.\\.\\. ?|[.,*] )${kind} EMERGENCY FOR\\b(?![^.]*\\bCANCEL)`);
const ANNOUNCED = { tornado: announced("TORNADO"), flood: announced("FLASH FLOOD") };

/**
 * Whether a warning is an emergency. "declared": the NWS's tag says so, or its text or headline announces it, "...FLASH
 * FLOOD EMERGENCY FOR ROSWELL...", "This is a FLASH FLOOD EMERGENCY for". "named": by its words all the same, for all of
 * its area or a part, "remains in effect for areas along the Guadalupe River". Both are one, with the sound and the
 * alarm at night. Only, a declared one is news again after one that was named (NAMED_ONLY in alerting/told.ts).
 *
 * In what can be one, any mention counts but those that say it's over or not there yet: one too many is better than one too few. What it has
 * to answer is in alerting/emergency-checks.json. WarningRules.java has the same for Android.
 */
export type Emergency = "declared" | "named" | null;
export function emergencyIn(event: string, threat: { tornado?: string; flood?: string }, ...says: readonly (string | undefined)[]): { tornado: Emergency; flood: Emergency } {
  const found: { tornado: Emergency; flood: Emergency } = { tornado: null, flood: null };
  // The text is sent in lines of 69 letters: any of these can be split over two.
  const texts = says.flatMap((words) => (words && WORDS.test(words) ? words.toUpperCase().replace(/\s+/g, " ") : []));
  for (const s of texts) {
    for (const m of s.matchAll(EMERGENCY)) {
      const kind = m[1] === "FLOOD" ? "flood" : "tornado";
      if (CAN_BE[kind].test(event) && isOn(s.slice(0, m.index), s.slice(m.index + m[0].length))) found[kind] = "named";
    }
    if (CAN_BE.flood.test(event) && PLAIN_EMERGENCY.test(s)) found.flood = "named";
  }
  for (const kind of ["tornado", "flood"] as const) if (threat[kind] === "CATASTROPHIC" || (found[kind] && texts.some((s) => ANNOUNCED[kind].test(s)))) found[kind] = "declared";
  return found;
}

/** A warning's impact-based tags (damage threat, tornado detection), however they were sent. */
export interface ImpactTags {
  event: string;
  tornadoThreat?: string | null;
  tstmThreat?: string | null;
  ffThreat?: string | null;
  tornadoDetection?: string | null;
  tornadoEmergency?: boolean;
  ffEmergency?: boolean;
  pds?: boolean;
}

/** The tags a warning shows (TORNADO EMERGENCY, PDS, OBSERVED…) and the rank they add. */
export function impactTags(w: ImpactTags): { tags: string[]; bonus: number } {
  const tags: string[] = [];
  if (w.tornadoThreat === "CATASTROPHIC" || w.tornadoEmergency) tags.push("TORNADO EMERGENCY");
  else if (w.tornadoThreat === "CONSIDERABLE" || w.pds) tags.push("PDS");
  if (w.ffThreat === "CATASTROPHIC" || w.ffEmergency) tags.push("FLASH FLOOD EMERGENCY");
  else if (w.ffThreat === "CONSIDERABLE") tags.push("CONSIDERABLE");
  if (w.tornadoDetection === "OBSERVED") tags.push("OBSERVED");
  else if (w.tornadoDetection === "POSSIBLE" && w.event === "Severe Thunderstorm Warning") tags.push("TORNADO POSSIBLE");
  if (w.tstmThreat === "DESTRUCTIVE") tags.push("DESTRUCTIVE");
  else if (w.tstmThreat === "CONSIDERABLE") tags.push("CONSIDERABLE");

  let bonus = 0;
  if (tags.includes("TORNADO EMERGENCY") || tags.includes("FLASH FLOOD EMERGENCY")) bonus += 60;
  else if (tags.includes("PDS") || tags.includes("DESTRUCTIVE")) bonus += 25;
  if (tags.includes("OBSERVED")) bonus += 10;
  return { tags, bonus };
}

/** The states of an alert whose area list names forecast zones, which come without: "Le Sueur; Rice; Blue Earth". */
function zoneStates(areaDesc: string | undefined, codes: readonly string[] | undefined): string[] {
  if (!codes?.length || /, [A-Z]{2}(?:;|$)/.test(areaDesc ?? "")) return [];
  return [...new Set(codes.map((c) => c.slice(0, 2)))].filter((s) => s in US_STATES);
}

/** One message, read with care; throws when nothing says what it is. */
export function normalizeAlert(f: RawAlertFeature): WeatherAlert {
  const read = readable(f);
  if (!read) throw new Error("a message without a kind");
  return asAlert(read);
}

/** `f`: as `readable` gives it. */
export function asAlert(f: RawAlertFeature): WeatherAlert {
  const p = f.properties;
  const params = p.parameters;
  const tornadoDetection = first(params, "tornadoDetection");
  const tornadoThreat = first(params, "tornadoDamageThreat");
  const tstmThreat = first(params, "thunderstormDamageThreat");
  const ffThreat = first(params, "flashFloodDamageThreat");
  const description = p.description ?? "";
  const nwsHeadline = first(params, "NWSheadline");
  const { tornado, flood } = emergencyIn(p.event, { tornado: tornadoThreat, flood: ffThreat }, description, nwsHeadline);
  const onlyNamed = [...(tornado === "named" ? ["TORNADO EMERGENCY"] : []), ...(flood === "named" ? ["FLASH FLOOD EMERGENCY"] : [])];
  const { tags, bonus } = impactTags({
    event: p.event,
    tornadoThreat,
    tstmThreat,
    ffThreat,
    tornadoDetection,
    tornadoEmergency: !!tornado,
    ffEmergency: !!flood,
    // Can be split over two lines.
    pds: /PARTICULARLY\s+DANGEROUS\s+SITUATION/i.test(description),
  });
  // Below the mildest advisory, and at sea below the mildest there: every list is asked for anew each minute, so it moves up in time.
  // A flash flood watch mostly comes as a "Flood Watch" that says so in its text: it stays above.
  const later = LATER.test(p.event) && !/flash\s+flood/i.test(description) && Date.parse(p.onset ?? "") - trueNow() > LATER_MS;
  const kind = later ? (alertCategory(p.event) === "marine" ? "marine" : "advisory") : null;
  // With an outline it's about a storm. For whole counties, "patchy black ice", the weather service puts it below its advisories.
  const base = kind ? CATEGORY_RANK[kind] - 0.5 : p.event === "Special Weather Statement" && !f.geometry ? CATEGORY_RANK.statement : baseRank(p.event);
  // Most watches are "Severe".
  const severity = kind ? SEVERITY_RANK.Minor! : (SEVERITY_RANK[p.severity ?? ""] ?? 0);
  const rank = base + severity + bonus + FLOOD_RANK[floodLevel({ event: p.event, description })];
  const vtec = eventLine(params?.VTEC);
  const refs = (p.references ?? []).map((r) => r?.identifier).filter((id): id is string => typeof id === "string" && !!id);
  const firstSent = (p.references ?? [])
    .map((r) => r?.sent)
    .filter((at): at is string => typeof at === "string" && Date.parse(at) < Date.parse(p.sent))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];

  const states = zoneStates(p.areaDesc, p.geocode?.UGC);
  return {
    id: p.id,
    event: p.event,
    headline: nwsHeadline || p.headline || null,
    severity: p.severity ?? "Unknown",
    urgency: p.urgency ?? "Unknown",
    certainty: p.certainty ?? "Unknown",
    sent: p.sent,
    effective: p.effective,
    ...(p.onset && Date.parse(p.onset) > Date.parse(p.sent) ? { onset: p.onset } : {}),
    expires: p.expires,
    ends: p.ends ?? null,
    areaDesc: p.areaDesc ?? "",
    ...(states.length ? { states } : {}),
    sender: p.senderName ?? "National Weather Service",
    description,
    instruction: p.instruction ?? null,
    hazards: {
      maxHail: hailTag(first(params, "maxHailSize")),
      maxWind: windTag(first(params, "maxWindGust")),
      tornado: tornadoDetection,
      damageThreat: tornadoThreat ?? tstmThreat ?? ffThreat,
    },
    tags,
    ...(onlyNamed.length ? { onlyNamed } : {}),
    color: hazardColor(p.event),
    rank,
    motion: parseEventMotion(first(params, "eventMotionDescription")),
    geometry: f.geometry as PolygonalGeometry | null,
    ...(refs.length ? { references: refs } : {}),
    ...(firstSent ? { issued: firstSent } : {}),
    ...(vtec ? { vtec } : {}),
  };
}

/** Longer than the NWS goes without a new message somewhere (7 minutes at most on a quiet evening). */
const LIST_PAUSE_MS = 20 * 60_000;

/**
 * How far this device's clock is ahead, in ms (below 0), by when the NWS's list of alerts last changed; 0 while that
 * can't be told from a pause. Such a device takes a warning that's in effect for one that has ended.
 *
 * Never the other way: a time from the NWS that's wrong would then end warnings that are in effect, and a device whose
 * clock is behind needs no help, for the NWS lists none that has ended.
 */
export function clockOff(listChanged: string | undefined, now: number): number {
  const off = Date.parse(listChanged ?? "") - now;
  return off < -LIST_PAUSE_MS ? off : 0;
}

/** Not a real one: only a question that can't leave them out brings these. */
const NOT_ACTUAL = /^(?:test|exercise|draft|system)$/i;

/** A list's alerts, and the messages in it that say nothing of what they are (`unread`). None of them takes another with it. */
export function readAlerts(features: readonly unknown[], now = trueNow()): { alerts: WeatherAlert[]; unread: unknown[] } {
  const unread: unknown[] = [];
  const alerts = features.flatMap((f) => {
    try {
      const status = fields(fields(f).properties).status;
      if (typeof status === "string" && NOT_ACTUAL.test(status)) return [];
      const read = readable(f);
      if (!read) {
        const p = fields(fields(f).properties);
        const end = zoned(p.ends) ?? zoned(p.expires);
        if (!/^cancel/i.test(text(p.messageType) ?? "") && !(end && isPast(Date.parse(end), now))) unread.push(f);
        return [];
      }
      let a: WeatherAlert;
      // A cancellation carries the warning's event and rank but ends it: never show or notify it as one.
      return read.properties.messageType === "Cancel" || hasEnded((a = asAlert(read)), now) ? [] : a;
    } catch {
      unread.push(f);
      return [];
    }
  });
  return { alerts: alerts.sort((a, b) => b.rank - a.rank || Date.parse(b.sent) - Date.parse(a.sent)), unread };
}
export const normalizeAlerts = (features: readonly unknown[], now?: number): WeatherAlert[] => readAlerts(features, now).alerts;

/** A storm's warning, which always has an outline, came without: it can't be on the map, and stands in the list by its counties. */
export const lacksOutline = (a: Pick<WeatherAlert, "event" | "geometry" | "source">): boolean => !a.geometry && (a.source ?? "nws") === "nws" && a.event.endsWith("Warning") && (POLYGON_EVENTS as readonly string[]).includes(a.event);

export type { RawAlertFeature };

/** How long a failed source's last polygons stay on the map. */
const KEEP_MS = 15 * 60_000;
/** One without an end that can be read (it's empty then) stays this long at most, and Germany's. */
const KEEP_GRAVE_MS = 60 * 60_000;
/**
 * Whether one from a list this old still stands while its service can't be reached. Longer than the rest: Canada's and
 * Germany's to take cover for, a tornado or the worst color they have. Not the US's: the country's own list says when
 * those are over, and has rules of its own for when it can't be had.
 */
const staysKept = (a: WeatherAlert, age: number) => {
  const canada = a.source === "eccc";
  const grave = (canada || a.source === "dwd") && a.category === "warning" && (a.severity === "Extreme" || a.event === "Tornado Warning");
  return age < (!grave ? KEEP_MS : canada && (a.ends || a.expires) ? Infinity : KEEP_GRAVE_MS);
};

/**
 * An answer with a source missing would wipe that source's watches and
 * advisories off the map: keep the ones from the last answer (`before`, loaded
 * at `loadedAt`) that haven't ended, for a while, and those to take cover for longer (`staysKept`): with no word from there,
 * that such a warning is gone is the worse mistake. `kept` says how old they are. When the answer says which
 * US alerts it lacks (`missing`), exactly those are kept, for as long as they're out.
 * When a list of the server's is old itself (`read`), it counts as kept since then.
 */
export function keepFailedSources(next: HazardsResponse, before: HazardsResponse | undefined, loadedAt: number, now = Date.now()): HazardsResponse {
  const { read } = next;
  if (read) next = { ...next, kept: Object.fromEntries(Object.entries(read).map(([source, at]) => [source, ownTime(at)])) };
  if (!next.failed.length || !before) return next;
  const on = (a: WeatherAlert) => !hasEnded(a, trueTime(now));
  const lacking = next.missing && new Set(next.missing);
  const held = lacking ? before.alerts.filter((a) => on(a) && lacking.delete(a.id)) : [];
  // It isn't known what's out, and the last answer lacked some shapes itself: what it lacked is still missing.
  const missing = lacking ? [...lacking] : next.failed.includes("nws") ? before.missing : undefined;
  const kept: NonNullable<HazardsResponse["kept"]> = { ...next.kept };
  for (const source of next.failed) {
    if (source === "nws" && lacking) continue;
    const at = before.kept?.[source] ?? (before.failed.includes(source) && !(source === "nws" && missing) ? undefined : loadedAt);
    if (at != null && (now - at < KEEP_MS || before.alerts.some((a) => a.source === source && staysKept(a, now - at) && on(a)))) kept[source] = at;
  }
  if (!Object.keys(kept).length && !lacking) return next;
  const have = new Set(next.alerts.map((a) => a.id));
  const old = before.alerts.filter((a) => a.source && a.source in kept && !have.has(a.id) && on(a) && staysKept(a, now - kept[a.source]!));
  return {
    ...next,
    alerts: [...next.alerts, ...held, ...old].sort((a, b) => b.rank - a.rank),
    failed: lacking && !lacking.size ? next.failed.filter((s) => s !== "nws") : next.failed,
    kept,
    // What it may have lacked it still lacks.
    unsure: before.unsure,
    ...(missing && { missing }),
  };
}

type LoadState = Parameters<typeof alertsUnknown>[0];

/**
 * For React Query, in place of going over 100,000 corners at each answer: an alert that is still out stays the same
 * object, so the map sees what's new, and with nothing new the answer stays the one before. Packs bring them that way;
 * from anywhere else they're new objects each time, told apart by id and all they say.
 */
export function sameHazards(before: unknown, next: unknown): HazardsResponse {
  const [old, now] = [before as HazardsResponse | undefined, next as HazardsResponse];
  if (!old || old === now) return now;
  let { alerts } = now;
  if (!now.packed) {
    const had = new Map(old.alerts.map((a) => [a.id, a]));
    alerts = alerts.map((a) => {
      const b = had.get(a.id);
      return b && (a === b || JSON.stringify(a) === JSON.stringify(b)) ? b : a;
    });
  }
  const said = ({ failed, missing, kept, part, unsure }: HazardsResponse) => JSON.stringify([failed, missing, kept, part, unsure]);
  if (alerts.length !== old.alerts.length || !alerts.every((a, i) => a === old.alerts[i])) return { ...now, alerts };
  // The same alerts in a later answer: which one it was counts for telling an older one (newestHazards).
  return said(old) === said(now) && old.made?.run === now.made?.run && old.made?.n === now.made?.n ? old : { ...now, alerts: old.alerts };
}

/** A list from another server, or from one that was started anew, only counts as older than the page's for this long: then its clock was wrong. */
const OLDER_MS = 5 * 60_000;

/**
 * The hazard map's list to go by: this one, unless it's from before the one the page has (as `newest` in
 * lib/warnings-age.ts for the warnings). Cloudflare keeps the list of packs and the whole list apart, and has more than
 * one place that keeps them: the next answer may be some seconds older than the last. It would take away an alert that
 * has just come, and bring back one that's over. Our server numbers its answers, so there's no guessing.
 */
export function newestHazards(answer: HazardsResponse, before: HazardsResponse | undefined): HazardsResponse {
  if (!before?.made) return answer;
  if (answer.made?.run === before.made.run) return answer.made.n < before.made.n ? before : answer;
  // One that is standing in since before the page's own.
  const at = (list: HazardsResponse) => list.asOf ?? Date.parse(list.updated);
  if (!answer.made && !answer.asOf) return answer; // straight from the source
  const sentSince = answer.alerts.some((a) => Date.parse(a.sent) > at(before));
  return at(answer) < at(before) && !sentSince && trueNow() - at(before) < OLDER_MS ? before : answer;
}

/**
 * Several answers as one. A class, because React Query goes over plain objects point by point to see whether they
 * changed, on every step of every request: with the whole country's shapes in it that held the page up while it opened.
 */
class JoinedHazards implements HazardsResponse {
  readonly alerts: WeatherAlert[];
  readonly updated: string;
  readonly failed: HazardsResponse["failed"];
  readonly missing: string[];
  readonly kept: NonNullable<HazardsResponse["kept"]>;
  constructor(readonly answers: readonly HazardsResponse[]) {
    this.alerts = answers.flatMap((d) => d.alerts).sort((a, b) => b.rank - a.rank);
    this.updated = answers.map((d) => d.updated).sort()[0]!;
    this.failed = answers.flatMap((d) => d.failed);
    this.missing = answers.flatMap((d) => d.missing ?? []);
    this.kept = Object.assign({}, ...answers.map((d) => d.kept));
  }
}
/** The last answer put together, by its first part: the same parts are the same answer. */
const joined = new WeakMap<HazardsResponse, JoinedHazards>();
function join(answers: readonly HazardsResponse[]): JoinedHazards | undefined {
  const [first] = answers;
  if (!first) return undefined;
  const last = joined.get(first);
  if (last && last.answers.length === answers.length && last.answers.every((d, i) => d === answers[i])) return last;
  const next = new JoinedHazards(answers);
  joined.set(first, next);
  return next;
}

/** The hazard map's sources, each loaded on its own, as one answer: whatever is here so far, and the state of each. */
export function joinHazards(sources: readonly (LoadState & { data?: HazardsResponse })[]) {
  const here = sources.filter((q) => q.data);
  return {
    data: join(here.map((q) => q.data!)),
    /** When the oldest of them was loaded. */
    dataUpdatedAt: here.length ? Math.min(...here.map((q) => q.dataUpdatedAt)) : 0,
    /** Whether one of them has no answer at all yet, good or bad. */
    waiting: here.length < sources.length || here.some((q) => q.data!.part),
    sources: sources.map((q): LoadState => ({ data: !!q.data, error: q.error, errorUpdateCount: q.errorUpdateCount, failureCount: q.failureCount, fetchStatus: q.fetchStatus, dataUpdatedAt: q.dataUpdatedAt })),
  };
}

/** Whether an alert has ended, by every clock there is (`isPast`). */
export const hasEnded = (a: Ending, now: number): boolean => isPast(endsAt(a), now);
export type Ending = Parameters<typeof endsAt>[0];

/** The alerts that haven't ended yet; the same list when none has (a failing feed keeps its last answer, ended warnings and all). */
export function inEffect<T extends Ending>(alerts: T[], now: number): T[] {
  const over = (a: T) => hasEnded(a, now);
  return alerts.some(over) ? alerts.filter((a) => !over(a)) : alerts;
}

/** Two fixes of one spot, each good to about 100 m, are hardly farther apart. */
const SAME_SPOT_KM = 0.3;
const sameSpot = (a: LatLon, b: LatLon) => haversineKm(a, b) <= SAME_SPOT_KM;

/**
 * Whether an alert given for `asked` is one for `place` as well. A drawn area holds it or doesn't. One for a whole
 * county or zone comes without, and the county line may run between the two: only on the same spot.
 */
export const alsoFor = (a: WeatherAlert, asked: LatLon, place: LatLon) => (a.geometry ? geometryContains(a.geometry, place) : sameSpot(asked, place));

/** What the NWS answered for a spot, and when. */
export interface SpotAnswer extends Pick<AlertsResponse, "alerts" | "updated" | "partial" | "listChanged" | "othersAt"> {
  asked: LatLon;
  at: number;
}

export interface KnownAlerts {
  /** The place's alerts. An empty list says nothing unless it's `answered`. */
  here: WeatherAlert[];
  /** The other alerts of the last answers, while the place's own isn't the newest: the storm of one may be on its way to it. */
  around: WeatherAlert[];
  /** The place has an answer of its own, and no newer one takes back a warning that is in it. */
  answered: boolean;
  /** The newest answer for this spot: the place's own, or one a few steps away. */
  latest: SpotAnswer | undefined;
  /** While only the national list stands in for the place's own: when the alerts in `here` that aren't of its kinds were told. */
  othersAt?: number;
}

/** Whether an answer that got here later was made before another one all the same: our server hands out lists it has kept. */
const madeBefore = (a: SpotAnswer, b: SpotAnswer) => Date.parse(a.listChanged ?? "") < Date.parse(b.listChanged ?? "");
/** Whether `n` knows more than `x`: made later by the weather service's own time, or where that doesn't tell, here later. */
const knowsMore = (n: SpotAnswer, x: SpotAnswer) => madeBefore(x, n) || (n.at > x.at && !madeBefore(n, x));
/** When an answer was told what a county-wide alert or a watch is about: with only the national list standing in, before that. */
const othersToldAt = (x: SpotAnswer) => x.othersAt ?? (x.partial ? undefined : x.at);
/** Whether `n` can say that `a`, told with `x`, is over because it lacks it. */
const canTell = (a: WeatherAlert, n: SpotAnswer, x: SpotAnswer) => {
  if (inNationalList(a) || (!n.partial && !x.partial)) return knowsMore(n, x);
  return (othersToldAt(n) ?? -Infinity) > (othersToldAt(x) ?? x.at);
};
/** Whether an alert was sent after this list was made: then the list can't say that it's over. */
const sentAfter = (a: WeatherAlert, n: SpotAnswer) => Date.parse(a.sent) > Date.parse(n.listChanged ?? "");

/** An answer this much older than the newest one says nothing of now any more. */
const OUTDATED_MS = 30 * 60_000;

/**
 * What the last answers say of a place: its own (`own`) alone when it's the newest. Otherwise all of them, because
 * after a look at another town the newest one says nothing of home, and after a few steps and back it knows more than
 * the place's own; and when that is only the national list standing in (`partial`), what else is out here was told
 * before. An alert is over once a newer answer names it as replaced, or lacks it for a spot it was for.
 */
export function lastKnown(answers: readonly SpotAnswer[], place: LatLon, own?: SpotAnswer): KnownAlerts {
  if (own && !own.partial && !answers.some((x) => x.at > own.at || madeBefore(own, x))) return { here: own.alerts, around: [], answered: true, latest: own };
  const all = own ? [...answers, own] : answers;
  const newest = Math.max(...all.map((x) => x.at));
  // (With only the national list for the place, what it was told before is all there is.)
  const recent = all.filter((x) => own?.partial || newest - x.at <= OUTDATED_MS).sort((x, y) => y.at - x.at);
  const here = new Map<string, WeatherAlert>();
  const around = new Map<string, WeatherAlert>();
  let othersAt: number | undefined;
  recent.forEach((x) => {
    const others = recent.filter((n) => n !== x);
    // What the place itself was told stays longer: an update can leave out a spot some way off and still hold the place,
    // and the county line can run between the place and one a step away.
    const wasFor = (a: WeatherAlert, spot: LatLon) => alsoFor(a, x.asked, spot) && (x !== own || (!!a.geometry && sameSpot(spot, place)));
    for (const a of x.alerts) {
      if (others.some((n) => (knowsMore(n, x) && n.alerts.some((b) => b.references?.includes(a.id))) || (canTell(a, n, x) && !sentAfter(a, n) && wasFor(a, n.asked) && !n.alerts.some((b) => b.id === a.id)))) continue;
      const isHere = x === own || alsoFor(a, x.asked, place);
      // Longer than that only what the national list can't tell, and only for the place itself.
      if (newest - x.at > OUTDATED_MS && (!isHere || inNationalList(a))) continue;
      (isHere ? here : around).set(a.id, a);
      if (isHere && own?.partial && !inNationalList(a)) othersAt = Math.min(othersAt ?? Infinity, x.othersAt ?? x.at);
    }
  });
  return {
    here: [...here.values()],
    around: [...around.values()].filter((a) => !here.has(a.id)),
    answered: !!own && own.alerts.every((a) => here.has(a.id) || (!!own.partial && !inNationalList(a))),
    latest: recent.find((x) => sameSpot(x.asked, place)),
    ...(othersAt !== undefined && { othersAt }),
  };
}

/**
 * What a page shows of a `partial` answer: with the watches and county-wide alerts of the place's last own list, until
 * they end or an own list comes. One may have been cancelled since, so the page says when they were last checked
 * (`othersAt`); but nobody loses a hurricane warning because the weather service refused a question.
 */
export function withOthers(said: AlertsResponse, before: { data?: AlertsResponse; dataUpdatedAt: number } | undefined): AlertsResponse {
  // Our server has them from the weather service's map: what that didn't have when it was made isn't in here.
  const mapAt = said.partial && said.othersUpdated ? ownTime(Date.parse(said.othersUpdated)) : undefined;
  const answer = mapAt === undefined ? said : { ...said, othersAt: mapAt };
  const last = before?.data;
  if (!answer.partial || !last || !before.dataUpdatedAt) return answer;
  // It said itself that it doesn't warn for this place.
  if (last.covered === false) return last;
  // (A stand-in can have some of them itself, from our map.)
  const othersAt = last.partial ? (last.othersAt ?? (last.alerts.some((a) => !inNationalList(a)) ? knownAt(before) : undefined)) : knownAt(before);
  const replaced = new Set(answer.alerts.flatMap((a) => a.references ?? []));
  // An update has a new id, and the map doesn't say what it replaces: one that a newer map has again by its number, or without one by its kind, is that.
  const again = (a: WeatherAlert) => mapAt !== undefined && mapAt > (othersAt ?? 0) && answer.alerts.some((b) => (eventNumber(a) && eventNumber(b) ? eventNumber(a) === eventNumber(b) : b.event === a.event));
  const others = last.alerts.filter((a) => !inNationalList(a) && !replaced.has(a.id) && !answer.alerts.some((b) => b.id === a.id) && !again(a));
  const at = mapAt === undefined ? othersAt : others.length && othersAt != null ? Math.min(othersAt, mapAt) : mapAt;
  return { ...answer, alerts: [...answer.alerts, ...others].sort((a, b) => b.rank - a.rank), ...(at != null && { othersAt: at }) };
}

/**
 * How long the alerts can go without a successful refresh before the page says that it can't check. They're asked for
 * every minute, so by then asking has failed: a warning may have come since, and "No warnings" no longer stands.
 */
const UNCHECKED_MS = 2 * 60_000;
/** The hazard map's sources change more slowly, and are asked for less often. */
export const STALE_MS = 10 * 60_000;

/**
 * Whether the alerts for the selected place can't be relied on: none could be
 * loaded, or the last ones are older than `atMost` and refreshing them fails.
 */
export function alertsUnknown(
  q: { data?: unknown; error: unknown; errorUpdateCount: number; failureCount?: number; fetchStatus: string; dataUpdatedAt: number },
  now: number,
  atMost = UNCHECKED_MS,
): boolean {
  const old = now - trueTime(q.dataUpdatedAt) > atMost;
  // The second failed try tells enough: there's no telling how long the rest take.
  const failing = q.error != null || (q.failureCount ?? 0) > 1;
  if (q.fetchStatus === "paused") return !q.data || old; // no connection
  // With nothing loaded yet, a new try clears `error` while it runs: it still has only failed so far.
  if (!q.data) return failing || q.errorUpdateCount > 0;
  return failing && old;
}
