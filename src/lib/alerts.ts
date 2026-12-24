/**
 * NWS CAP alert normalisation: hazard colours (NWS standard), impact tags
 * (PDS / emergency / observed / destructive) and a severity rank used for
 * sorting and z-ordering polygons.
 */
import { isPast, trueNow, trueTime } from "./feeds/true-time";
import { eventLine } from "./alerting/told";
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
  return "statement";
}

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

export const baseRank = (event: string) => BASE_RANK[event] ?? CATEGORY_RANK[alertCategory(event)];

/** What the weather service gives storm-based warnings as severity, for lists that come without. */
export const usualSeverity = (event: string): "Extreme" | "Severe" => (event === "Tornado Warning" || event === "Extreme Wind Warning" ? "Extreme" : "Severe");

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

const first = (p: Record<string, string[] | undefined> | undefined, k: string) => p?.[k]?.[0];

/** The hail tag in inches ("Up to .75" → "0.75"); warnings without hail say "0.00". */
function hailTag(v: string | undefined): string | undefined {
  const inches = Number(/\d*\.?\d+/.exec(v ?? "")?.[0]);
  return inches > 0 ? inches.toFixed(2) : undefined;
}
/** The wind tag as sent ("60 MPH", "34 knots"), unless it's zero. */
const windTag = (v: string | undefined) => (v && /[1-9]/.test(v) ? v : undefined);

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

/** Where an alert is, for a small card: its first county or forecast zone, with the state, which zones come without. */
export function firstPlace(a: Pick<WeatherAlert, "areaDesc" | "states">): string {
  const area = a.areaDesc.split(";")[0]!.trim();
  return area && a.states?.length ? `${area}, ${a.states.join("/")}` : area;
}

export function normalizeAlert(f: RawAlertFeature): WeatherAlert {
  const p = f.properties;
  const params = p.parameters;
  const tornadoDetection = first(params, "tornadoDetection");
  const tornadoThreat = first(params, "tornadoDamageThreat");
  const tstmThreat = first(params, "thunderstormDamageThreat");
  const ffThreat = first(params, "flashFloodDamageThreat");
  const description = p.description ?? "";
  // The text is sent in lines of 69 letters: any of these can be split over two.
  const { tags, bonus } = impactTags({
    event: p.event,
    tornadoThreat,
    tstmThreat,
    ffThreat,
    tornadoDetection,
    tornadoEmergency: /TORNADO\s+EMERGENCY/i.test(description),
    ffEmergency: /FLASH\s+FLOOD\s+EMERGENCY/i.test(description),
    pds: /PARTICULARLY\s+DANGEROUS\s+SITUATION/i.test(description),
  });
  const rank = baseRank(p.event) + (SEVERITY_RANK[p.severity ?? ""] ?? 0) + bonus;
  const vtec = eventLine(params?.VTEC);
  const refs = (p.references ?? []).map((r) => r?.identifier).filter((id): id is string => typeof id === "string" && !!id);
  const firstSent = (p.references ?? [])
    .map((r) => r?.sent)
    .filter((at): at is string => typeof at === "string" && Date.parse(at) < Date.parse(p.sent))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];

  const states = zoneStates(p.areaDesc, p.geocode?.UGC);
  const geometry =
    f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon")
      ? (f.geometry as PolygonalGeometry)
      : null;

  return {
    id: p.id ?? f.id ?? `${p.event}-${p.sent}`,
    event: p.event,
    headline: first(params, "NWSheadline") ?? p.headline ?? null,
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
    color: hazardColor(p.event),
    rank,
    motion: parseEventMotion(first(params, "eventMotionDescription")),
    geometry,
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

export function normalizeAlerts(features: RawAlertFeature[], now = trueNow()): WeatherAlert[] {
  return features
    // A cancellation carries the warning's event and rank but ends it: never show or notify it as one.
    .filter((f) => f?.properties?.event && f.properties.messageType !== "Cancel" && !hasEnded(f.properties, now))
    .map(normalizeAlert)
    .sort((a, b) => b.rank - a.rank || Date.parse(b.sent) - Date.parse(a.sent));
}

export type { RawAlertFeature };

/**
 * Hazard-map polygons to draw next to the storm-based warnings: the kinds the
 * user picked, other countries' only when wanted (all of theirs when no kind is
 * picked beside them), and nothing the warnings feed already has (it carries
 * the full text).
 */
export function visibleHazards(hazards: readonly WeatherAlert[], warnings: readonly WeatherAlert[], kinds: readonly AlertCategory[], intl: boolean): WeatherAlert[] {
  const have = new Set(warnings.map((a) => a.id));
  const want = new Set(kinds);
  return hazards.filter(
    (a) => {
      const foreign = a.source === "eccc" || a.source === "dwd";
      if (!a.geometry || have.has(a.id) || (foreign && !intl)) return false;
      return want.has(a.category ?? alertCategory(a.event)) || (foreign && !want.size);
    },
  );
}

/** How long a failed source's last polygons stay on the map. */
const KEEP_MS = 15 * 60_000;

/**
 * An answer with a source missing would wipe that source's watches and
 * advisories off the map: keep the ones from the last answer (`before`, loaded
 * at `loadedAt`) that haven't ended, for a while. When the answer says which
 * US alerts it lacks (`missing`), exactly those are kept, for as long as they're out.
 * When the server's US list is old itself (`asOf`), it counts as kept since then.
 */
export function keepFailedSources(next: HazardsResponse, before: HazardsResponse | undefined, loadedAt: number, now = Date.now()): HazardsResponse {
  if (next.asOf) next = { ...next, kept: { nws: next.asOf } };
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
    if (at != null && now - at < KEEP_MS) kept[source] = at;
  }
  if (!Object.keys(kept).length && !lacking) return next;
  const have = new Set(next.alerts.map((a) => a.id));
  const old = before.alerts.filter((a) => a.source && a.source in kept && !have.has(a.id) && on(a));
  return {
    ...next,
    alerts: [...next.alerts, ...held, ...old].sort((a, b) => b.rank - a.rank),
    failed: lacking && !lacking.size ? next.failed.filter((s) => s !== "nws") : next.failed,
    kept,
    ...(missing && { missing }),
  };
}

type LoadState = Parameters<typeof alertsUnknown>[0];

/**
 * For React Query, in place of going over 100,000 corners at each answer: an alert that is still out stays the same
 * object, so the map sees what's new, and with nothing new the answer stays the one before. Packs bring them that way;
 * from anywhere else they're new objects each time, told apart by id (a new outline comes with a new one) and end.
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
  const said = ({ failed, missing, asOf, kept, part }: HazardsResponse) => JSON.stringify([failed, missing, asOf, kept, part]);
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
function join(answers: readonly HazardsResponse[]): HazardsResponse | undefined {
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

/** Whether the hazard map may be missing something: a source that can't be loaded, or shapes that aren't here yet. */
export function hazardsIncomplete({ data, sources }: ReturnType<typeof joinHazards>, now: number): boolean {
  const kept = data?.kept ?? {};
  // A source that failed but still shows its last polygons (`kept`) isn't missing anything yet, while those aren't old.
  return sources.some((q) => alertsUnknown(q, now)) || !!data?.missing?.length || (data?.failed ?? []).some((s) => !kept[s]) || Object.values(kept).some((at) => now - trueTime(at) > STALE_MS);
}

/** Whether an alert has ended, by every clock there is (`isPast`). */
export const hasEnded = (a: { ends?: string | null; expires: string }, now: number): boolean => isPast(Date.parse(a.ends ?? a.expires), now);

/** The alerts that haven't ended yet; the same list when none has (a failing feed keeps its last answer, ended warnings and all). */
export function inEffect<T extends Pick<WeatherAlert, "ends" | "expires">>(alerts: T[], now: number): T[] {
  const over = (a: T) => hasEnded(a, now);
  return alerts.some(over) ? alerts.filter((a) => !over(a)) : alerts;
}

/**
 * The alerts in effect at a moment in the archive (`at`), or now (null). For a moment long ago no clock has a say
 * (`isPast`): by any of them every one of its warnings has ended.
 */
export function inEffectAt<T extends Pick<WeatherAlert, "ends" | "expires">>(alerts: T[], at: number | null, now: number): T[] {
  return at == null ? inEffect(alerts, now) : alerts.filter((a) => Date.parse(a.ends ?? a.expires) > at);
}

/** Two fixes of one spot, each good to about 100 m, are hardly farther apart. */
const SAME_SPOT_KM = 0.3;
const sameSpot = (a: LatLon, b: LatLon) => haversineKm(a, b) <= SAME_SPOT_KM;

/**
 * Whether an alert given for `asked` is one for `place` as well. A drawn area holds it or doesn't. One for a whole
 * county or zone comes without, and the county line may run between the two: only on the same spot.
 */
const alsoFor = (a: WeatherAlert, asked: LatLon, place: LatLon) => (a.geometry ? geometryContains(a.geometry, place) : sameSpot(asked, place));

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
export function withOthers(answer: AlertsResponse, before: { data?: AlertsResponse; dataUpdatedAt: number } | undefined): AlertsResponse {
  const last = before?.data;
  if (!answer.partial || !last || !before.dataUpdatedAt) return answer;
  // It said itself that it doesn't warn for this place.
  if (last.covered === false) return last;
  // (A stand-in can have some of them itself, from our map.)
  const othersAt = last.partial ? (last.othersAt ?? (last.alerts.some((a) => !inNationalList(a)) ? knownAt(before) : undefined)) : knownAt(before);
  const replaced = new Set(answer.alerts.flatMap((a) => a.references ?? []));
  const others = last.alerts.filter((a) => !inNationalList(a) && !replaced.has(a.id) && !answer.alerts.some((b) => b.id === a.id));
  return { ...answer, alerts: [...answer.alerts, ...others].sort((a, b) => b.rank - a.rank), ...(othersAt != null && { othersAt }) };
}

/** How long the alerts can go without a successful refresh before the page says so. */
const STALE_MS = 10 * 60_000;

/**
 * Whether the alerts for the selected place can't be relied on: none could be
 * loaded, or the last ones are old and refreshing them fails.
 */
export function alertsUnknown(
  q: { data?: unknown; error: unknown; errorUpdateCount: number; failureCount?: number; fetchStatus: string; dataUpdatedAt: number },
  now: number,
): boolean {
  const loadedAt = trueTime(q.dataUpdatedAt);
  if (q.fetchStatus === "paused") return !q.data || now - loadedAt > STALE_MS; // no connection
  // With nothing loaded yet, a new try clears `error` while it runs: it still has only failed so far.
  // And after the second failed try there's no telling how long the rest take.
  if (!q.data) return q.error != null || q.errorUpdateCount > 0 || (q.failureCount ?? 0) > 1;
  return q.error != null && now - loadedAt > STALE_MS;
}
