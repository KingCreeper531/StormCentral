/** Who warns at a place outside the lower 48 (./abroad), for parts that load later. */
import { type LatLon } from "./geo";
import { in48, knownIn48 } from "./us-outline";
import { inIslands, silent, inCanada, pointsAround, neighboursInReach } from "./abroad";

/**
 * Whether a place is where a neighbour warns, not the NWS. One at a border whose outline doesn't come isn't: a tornado
 * warning we have for it must get there, on the storm day when the file won't load too.
 */
export async function knownAbroad(p: LatLon): Promise<boolean> {
  if (in48(p.lat, p.lon) === null && (await knownIn48(p.lat, p.lon))) return inIslands(p);
  // (Only our server asks, so the lakes aren't in what a page loads.)
  return (inCanada(p) || silent(p)) && !(await import("./us-lakes").then((m) => m.inUsWater(p), () => true));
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

/** [south, west, north, east] of the US outside the 48 states: Alaska, Hawaii, Puerto Rico with the Virgin Islands, Guam with the Marianas, and American Samoa, but not the other one: at 171.4° west the weather service says it doesn't warn. Roughly, for this one question. */
export const ELSEWHERE_US = [
  [51, -180, 72, -129.9],
  [51, 172, 54, 180],
  [18, -179, 29, -154],
  [17.6, -68, 18.6, -64.5],
  [13, 144, 21, 147],
  [-15, -171.35, -10.8, -168],
] as const;

/** Whether nobody whose warnings we have warns for a place, neither the NWS nor Canada. False while that isn't sure, as at a coast. */
export function nobodyWarns(p: LatLon): boolean {
  if (in48(p.lat, p.lon) !== false || inCanada(p) || ELSEWHERE_US.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e)) return false;
  return silent(p) || usListTells(p, 400, false) === null;
}
