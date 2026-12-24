/**
 * What a list of warnings "within 100 miles" leaves out near a border: the NWS warns for the US only. Canada's list is
 * asked as well where Canada is in reach; Mexico has none we can read. A list may only be called empty, without "US",
 * when all of what's in reach was asked.
 */
import type { WeatherAlert } from "./api/types";
import { warnedByCanada } from "./canada";
import { distanceToGeometryKm, geometryContains, type LatLon } from "./geo";
import { in48States } from "./us-outline";

/** Land south of the US. Not the Gulf's or the Pacific's water, where the NWS warns ships. */
const inMexico = ({ lat, lon }: LatLon) => lat > 14 && lat < 32.72 && lon > -117.13 && lon < -97.15 && !(lat > 25.9 && lon > -97.4) && !in48States(lat, lon);
const inCanada = (p: LatLon) => warnedByCanada(p, null) && !in48States(p.lat, p.lon);

/** Which neighbours are within `radiusKm` of a place, looked for at points around it, some 40 km apart at 100 miles. */
export function neighboursInReach(at: LatLon, radiusKm: number): { canada: boolean; mexico: boolean } {
  const out = { canada: inCanada(at), mexico: inMexico(at) };
  const k = Math.cos((at.lat * Math.PI) / 180);
  for (let ring = 1; ring <= 4; ring++)
    for (let i = 0; i < 24; i++) {
      const [d, a] = [((radiusKm * ring) / 4 / 111.2) * 0.999, (i * Math.PI) / 12];
      const p = { lat: at.lat + d * Math.cos(a), lon: at.lon + (d * Math.sin(a)) / k };
      out.canada ||= inCanada(p);
      out.mexico ||= inMexico(p);
    }
  return out;
}

export interface NearAlert {
  alert: WeatherAlert;
  distanceKm: number;
  inside: boolean;
}

/** The alerts over a place or within `radiusKm` of it, what's over it first, then the most serious. `here`: those the place's own answer names, also without a shape. */
export function nearAlerts(alerts: readonly WeatherAlert[], here: readonly WeatherAlert[], at: LatLon, radiusKm: number): NearAlert[] {
  const out = new Map<string, NearAlert>();
  for (const a of alerts) {
    if (!a.geometry) continue;
    const inside = geometryContains(a.geometry, at);
    const distanceKm = inside ? 0 : distanceToGeometryKm(a.geometry, at);
    if (distanceKm <= radiusKm) out.set(a.id, { alert: a, distanceKm, inside });
  }
  for (const a of here) if (!out.has(a.id)) out.set(a.id, { alert: a, distanceKm: 0, inside: true });
  return [...out.values()].sort((x, y) => Number(y.inside) - Number(x.inside) || y.alert.rank - x.alert.rank || x.distanceKm - y.distanceKm);
}

/** Whether an empty list of nearby warnings covers all there is around: every neighbour in reach has a list, and it's here. */
export const allAsked = (reach: { canada: boolean; mexico: boolean }, canadaKnown: boolean): boolean => !reach.mexico && (!reach.canada || canadaKnown);
