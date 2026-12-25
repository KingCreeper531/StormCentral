/**
 * What a list of warnings "within 100 miles" leaves out near a border: the NWS warns for the US only. Canada's list is
 * asked as well where Canada is in reach; Mexico, the Bahamas, Cuba and the other islands have none we can read. A list may only be called empty, without "US",
 * when all of what's in reach was asked.
 */
import { withoutCopies } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { warnedByCanada } from "./canada";
import { distanceToGeometryKm, geometryContains, type LatLon } from "./geo";
import { in48, knownIn48 } from "./us-outline";
import { byDanger } from "./warning-advice";

/** Not known to be in the US: also while only the outline can tell and it isn't here yet. A neighbour is asked too then, and no list is called empty too soon. */
const maybeAbroad = ({ lat, lon }: LatLon) => in48(lat, lon) !== true;
/** Land south of the US. Not the Gulf's or the Pacific's water, where the NWS warns ships. */
const southOfUs = ({ lat, lon }: LatLon) => lat > 14 && lat < 32.72 && lon > -117.13 && lon < -97.15 && !(lat > 25.9 && lon > -97.4);
const inMexico = (p: LatLon) => southOfUs(p) && maybeAbroad(p);
/** [south, west, north, east] of islands with weather services of their own: the Bahamas, Cuba, the Dominican Republic, the British Virgin Islands and on. The sea between them counts too: it only makes the words more careful. */
const ISLANDS = [
  [20.8, -79.5, 27.3, -72.6],
  [19.7, -85, 23.3, -74],
  [17.5, -72, 20, -68.3],
  [18.3, -64.68, 18.8, -62.9],
  [10, -64.3, 18.3, -59],
] as const;
const inIslands = ({ lat, lon }: LatLon) => ISLANDS.some(([s, w, n, e]) => lat > s && lat < n && lon > w && lon < e);
/** Neighbours whose warnings nobody reads here. */
const silent = (p: LatLon) => inMexico(p) || inIslands(p);
/** Alaska's panhandle with its water, roughly along the border: Juneau, Sitka and Ketchikan are in, Whitehorse, Atlin and Prince Rupert aren't. */
const PANHANDLE = {
  type: "Polygon" as const,
  coordinates: [[[-141.1, 60.3], [-139.1, 60.3], [-137.5, 59], [-136.5, 59.5], [-135.5, 59.8], [-135, 59.7], [-134.95, 59.3], [-133.8, 58.8], [-133.4, 58.4], [-132, 57], [-131.8, 56.6], [-130.1, 56.1], [-130.01, 55.93], [-130, 55.3], [-130.6, 54.7], [-134, 54.6], [-139, 58], [-141.1, 59.4], [-141.1, 60.3]]],
};
const inCanada = (p: LatLon) => warnedByCanada(p, null) && !geometryContains(PANHANDLE, p) && maybeAbroad(p);

/**
 * Whether a place is where a neighbour warns, not the NWS. One at a border whose outline doesn't come isn't: a tornado
 * warning we have for it must get there, on the storm day when the file won't load too.
 */
export async function knownAbroad(p: LatLon): Promise<boolean> {
  if (in48(p.lat, p.lon) === null && (await knownIn48(p.lat, p.lon))) return inIslands(p);
  // (Only our server asks, so the lakes aren't in what a page loads.)
  return (inCanada(p) || silent(p)) && !(await import("./us-lakes").then((m) => m.inUsWater(p), () => true));
}

/** A place and points around it up to `radiusKm` away, some 40 km apart at 100 miles. */
function* pointsAround(at: LatLon, radiusKm: number): Generator<LatLon> {
  yield at;
  const k = Math.cos((at.lat * Math.PI) / 180);
  for (let ring = 1; ring <= 4; ring++)
    for (let i = 0; i < 24; i++) {
      const [d, a] = [((radiusKm * ring) / 4 / 111.2) * 0.999, (i * Math.PI) / 12];
      yield { lat: at.lat + d * Math.cos(a), lon: at.lon + (d * Math.sin(a)) / k };
    }
}

/** Which neighbours are within `radiusKm` of a place. */
export function neighboursInReach(at: LatLon, radiusKm: number): { canada: boolean; others: boolean } {
  const out = { canada: false, others: false };
  for (const p of pointsAround(at, radiusKm)) {
    out.canada ||= inCanada(p);
    out.others ||= silent(p);
  }
  return out;
}

/**
 * What an empty list that only has the US (its wildfires, its weather service's reports) says about the `radiusKm` around
 * a place: "all" that there is nothing; "us" that there's nothing in the US part; null nothing at all, for the US is out
 * of reach. `covered`: whether the NWS warns for the place, undefined while it hasn't said.
 */
export function usListTells(at: LatLon, radiusKm: number, covered: boolean | undefined): "all" | "us" | null {
  const reach = neighboursInReach(at, radiusKm);
  // In the 48 states the NWS warns: no need to wait for it to answer.
  if (covered ?? in48(at.lat, at.lon)) return reach.canada || reach.others ? "us" : "all";
  for (const p of pointsAround(at, radiusKm)) if (in48(p.lat, p.lon)) return "us";
  return null;
}

/** [south, west, north, east] of the US outside the 48 states: Alaska, Hawaii, Puerto Rico with the Virgin Islands, Guam with the Marianas, and Samoa. Roughly, for this one question. */
const ELSEWHERE_US = [
  [51, -180, 72, -129.9],
  [51, 172, 54, 180],
  [18, -179, 29, -154],
  [17.6, -68, 18.6, -64.5],
  [13, 144, 21, 147],
  [-15, -172, -10.8, -168],
] as const;

/** Whether nobody whose warnings we have warns for a place, neither the NWS nor Canada. False while that isn't sure, as at a coast. */
export function nobodyWarns(p: LatLon): boolean {
  if (in48(p.lat, p.lon) !== false || inCanada(p) || ELSEWHERE_US.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e)) return false;
  return silent(p) || usListTells(p, 400, false) === null;
}

/** Whether a place is surely outside the area the NWS warns for, in Canada or anywhere else. False while that isn't sure. */
export const outsideUs = (p: LatLon): boolean => in48(p.lat, p.lon) === false && (inCanada(p) || inIslands(p) || !ELSEWHERE_US.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e));

export interface NearAlert {
  alert: WeatherAlert;
  distanceKm: number;
  inside: boolean;
}

/** The alerts over a place or within `radiusKm` of it, what's over it first, then a tornado that is there, then the most serious. `here`: those the place's own answer names, also without a shape. */
export function nearAlerts(alerts: readonly WeatherAlert[], here: readonly WeatherAlert[], at: LatLon, radiusKm: number): NearAlert[] {
  const out = new Map<string, NearAlert>();
  const one = new Set(withoutCopies([...alerts, ...here]));
  for (const a of alerts) {
    if (!a.geometry || !one.has(a)) continue;
    const inside = geometryContains(a.geometry, at);
    const distanceKm = inside ? 0 : distanceToGeometryKm(a.geometry, at);
    if (distanceKm <= radiusKm) out.set(a.id, { alert: a, distanceKm, inside });
  }
  for (const a of here) if (one.has(a) && !out.has(a.id)) out.set(a.id, { alert: a, distanceKm: 0, inside: true });
  return [...out.values()].sort((x, y) => Number(y.inside) - Number(x.inside) || byDanger(x.alert, y.alert) || x.distanceKm - y.distanceKm);
}

/** Whether an empty list of nearby warnings covers all there is around: every neighbour in reach has a list, and it's here. */
export const allAsked = (reach: { canada: boolean; others: boolean }, canadaKnown: boolean): boolean => !reach.others && (!reach.canada || canadaKnown);
