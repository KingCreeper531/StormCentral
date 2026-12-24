/**
 * Radar's map while a red warning covers the place: where that is, the danger, and what's heading there. All else on
 * it waits behind "Show all", except what nobody may miss: a tornado someone reported, or a rotation a radar found,
 * inside the warning, and the hospitals close in. Pure; components/radar/radar-map leaves out what this says.
 */
import type { WeatherAlert } from "../api/types";
import type { StormReport } from "../feeds/storm-reports";
import { geometryContains, type LatLon } from "../geo";
import type { PlaceKind } from "../places/places";
import { slabLevel } from "../warning-advice";

/** What stays on the map; null when all of it does. */
export interface CalmMap {
  /** The areas of the place's red warnings. One without a drawn area is everywhere. */
  areas: readonly WeatherAlert["geometry"][];
}

/** The calm map for a place with these alerts, or null without a red warning among them. */
export function calmMap(alerts: readonly WeatherAlert[]): CalmMap | null {
  const red = alerts.filter((a) => slabLevel(a) === "red");
  return red.length ? { areas: red.map((a) => a.geometry) } : null;
}

const inside = (calm: CalmMap, p: LatLon) => calm.areas.some((g) => !g || geometryContains(g, p));

/** The signs of places that stay: hospitals always show, for who has them on. */
export const calmSigns = (kinds: readonly PlaceKind[]) => kinds.filter((k) => k === "hospital");

/** The official reports that stay: tornadoes and funnel clouds inside the warning. */
export const calmReports = (reports: readonly StormReport[], calm: CalmMap) => reports.filter((r) => (r.kind === "tornado" || r.kind === "funnel") && inside(calm, r));
/** The spotters' posts that stay. */
export const calmPosts = <T extends LatLon & { category: string }>(posts: readonly T[], calm: CalmMap) => posts.filter((p) => p.category === "tornado" && inside(calm, p));
/** The rotations that stay: inside the warning, or a storm on its way here (`arrows`). */
export const calmRotations = <T extends LatLon & { id: string }>(found: readonly T[], calm: CalmMap, arrows: ReadonlySet<string>) => found.filter((c) => arrows.has(c.id) || inside(calm, c));
