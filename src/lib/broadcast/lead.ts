/**
 * Which warning leads the picture: the one picked, or by itself the most
 * serious one near the place on air (inside the view, while a scene is on),
 * or none. And what the bar under it shows.
 */
import { startsAt } from "../alert-when";
import { endsAt } from "../alerting/told";
import { inEffect } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { distanceToGeometryKm, geometryContains, type BBox, type LatLon } from "../geo";
import { isTornadoNow } from "../warning-advice";
import { isEmergency } from "./kinds";

/** "auto": the most serious warning near the place. "none": just the place. Else the id of the one picked. */
export type LeadPick = "auto" | "none" | { id: string };

/** Warnings this close count as the place's: about as far as the map around one shows. */
export const LEAD_KM = 250;

/** The alert with this id, or the update that replaced it: the NWS gives each update of a warning a new id. */
export const following = (id: string, alerts: readonly WeatherAlert[]): WeatherAlert | undefined => alerts.find((a) => a.id === id) ?? alerts.find((a) => a.references?.includes(id));

/** Emergencies and a tornado that is there, then the kind, then its own rank (observed, destructive). */
const KIND_RANK: Readonly<Record<string, number>> = { "Tornado Warning": 3, "Extreme Wind Warning": 3, "Severe Thunderstorm Warning": 1, "Flash Flood Warning": 1 };
/** Among Canada's its color counts too, and a red one of any kind is a storm's equal. */
const COLOR = { Red: 100, Orange: 50, Yellow: 0 };
const seriousness = (a: WeatherAlert) => {
  const color = canadaColor(a);
  return (isEmergency(a) || isTornadoNow(a) ? 1000 : 0) + (KIND_RANK[a.event] ?? (color === "Red" ? 1 : 0)) * 200 + a.rank + (color ? COLOR[color] : 0);
};

function corners(a: WeatherAlert): number[][] {
  const g = a.geometry;
  return !g ? [] : g.type === "Polygon" ? (g.coordinates[0] ?? []) : g.coordinates.flatMap((p) => p[0] ?? []);
}
const inView = (a: WeatherAlert, v: BBox) => corners(a).some(([lon, lat]) => lon! >= v.west && lon! <= v.east && lat! >= v.south && lat! <= v.north);

export interface LeadInput {
  /** The moment on air. */
  now: number;
  pick: LeadPick;
  /** The warnings in effect (broadcastWarnings). */
  warnings: readonly WeatherAlert[];
  /** Everything on the map, for a pick of another kind (a watch, a winter storm warning). While it can't be loaded it may hold some that are over. */
  all?: readonly WeatherAlert[];
  place: LatLon;
  /** Those on the place's own list that came without an outline, by id: they're its own all the same. */
  own?: ReadonlySet<string>;
  /** What a scene shows: only warnings in it lead then. Null without a scene. */
  view?: BBox | null;
  /** The warning that leads now: it stays while nothing more serious comes up, so the picture doesn't jump between two. */
  before?: string | null;
}

/** The warnings that count as the place's, or as the scene's: the ones it shows. */
export const nearWarnings = ({ warnings, place, own, view = null }: Pick<LeadInput, "warnings" | "place" | "own" | "view">): WeatherAlert[] =>
  warnings.filter((a) => !a.geometry ? !view && !!own?.has(a.id) : (view ? inView(a, view) : geometryContains(a.geometry, place) || distanceToGeometryKm(a.geometry, place) <= LEAD_KM));

/** A red one of Canada's this close to a place in the U.S. is named beside it: the map around the place shows it, and nothing else would say what it is. */
export const ACROSS_KM = 80;

/**
 * The gravest across the border from a place or in a scene's view in the U.S.: one of Canada's in red, or for a tornado.
 * It doesn't lead by itself, for it isn't for the people there.
 */
export function acrossBorder(canada: readonly WeatherAlert[], { place, view = null }: Pick<LeadInput, "place" | "view">): WeatherAlert | null {
  const shown = (a: WeatherAlert) => !!a.geometry && (view ? inView(a, view) || geometryContains(a.geometry, { lat: (view.south + view.north) / 2, lon: (view.west + view.east) / 2 }) : distanceToGeometryKm(a.geometry, place) <= ACROSS_KM);
  return canada.filter((a) => (canadaColor(a) === "Red" || a.event === "Tornado Warning") && shown(a)).sort((x, y) => seriousness(y) - seriousness(x))[0] ?? null;
}

export function pickLead({ now, pick, warnings, all = [], place, own, view = null, before = null }: LeadInput): WeatherAlert | null {
  if (pick === "none") return null;
  if (pick !== "auto") {
    const picked = following(pick.id, warnings) ?? following(pick.id, inEffect([...all], now));
    // One that ended gives the lead back.
    if (picked) return picked;
  }
  const near = nearWarnings({ warnings, place, own, view })
    .map((a) => ({ a, weight: seriousness(a), km: !a.geometry || geometryContains(a.geometry, place) ? 0 : distanceToGeometryKm(a.geometry, place) }))
    .sort((x, y) => y.weight - x.weight || x.km - y.km || (endsAt(y.a) - endsAt(x.a) || 0));
  const best = near[0];
  if (!best) return null;
  const leading = before ? following(before, near.map((n) => n.a)) : undefined;
  const kept = leading && near.find((n) => n.a === leading)!;
  // The place's own warning takes over from one beside it that is no worse.
  return kept && kept.weight >= best.weight && !(best.km === 0 && kept.km > 0) ? kept.a : best.a;
}

/** How much of the warning's time is left, 0 to 100: from when it was first sent to when it ends. Null when it has no such time. */
export function timeLeftPct(a: Pick<WeatherAlert, "sent" | "issued" | "onset" | "ends" | "expires">, now: number): number | null {
  const from = startsAt(a, now) ?? Date.parse(a.issued ?? a.sent);
  const to = Date.parse(a.ends ?? a.expires);
  if (!(to > from) || !Number.isFinite(from)) return null;
  return Math.min(100, Math.max(0, Math.round((100 * (to - now)) / (to - from))));
}
