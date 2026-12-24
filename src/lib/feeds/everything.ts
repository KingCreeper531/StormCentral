/**
 * What stands in for a place's own list of alerts when the weather service refuses the question (`placeList` in
 * feeds/alerts.ts). Only our server needs it, so it isn't in the code every page starts with.
 */
import { normalizeAlerts, type RawAlertFeature } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { hearList } from "../device-clock";
import { distanceToEdgeKm, geometryContains, type LatLon } from "../geo";
import { fresh, HEADERS, listNow, NWS, STALE } from "./alerts";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import { featuresOf, upstreamJson } from "./upstream";

export { nwsZones } from "../nws-point";

/** Everything that is out: the list, and which alerts without an outline name a zone ("https://api.weather.gov/zones/county/WVC039"). */
export interface Everything {
  list: AlertsResponse;
  byZone: Map<string, WeatherAlert[]>;
  /** Whether each of them says where it is. One that doesn't could be anywhere. */
  placed: boolean;
}
/** Some 4 MB, so only loaded while places' own lists can't be had, for all of them at once; nobody waits for the next one (it's 90 seconds old at most then). */
export const everything = (): Promise<Everything> =>
  cached("alerts:everything", 30_000, async () => {
    const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string; pagination?: { next?: string } }>(`${NWS}?status=actual&message_type=alert,update`, { headers: HEADERS, timeoutMs: 20_000 });
    if (raw.pagination?.next) throw new Error("not the whole list of alerts");
    hearList(raw.updated);
    const alerts = normalizeAlerts(featuresOf(raw), listNow(raw.updated));
    const zones = new Map(featuresOf(raw).map((f) => [f.properties.id, f.properties.affectedZones]));
    // Something is always out somewhere.
    if (!alerts.length) throw new Error("not the whole list of alerts");
    const byZone = new Map<string, WeatherAlert[]>();
    for (const a of alerts) if (!a.geometry) for (const z of zones.get(a.id) ?? []) byZone.set(z, [...(byZone.get(z) ?? []), a]);
    return { list: fresh({ alerts, updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) }), byZone, placed: alerts.every((a) => a.geometry || zones.get(a.id)?.length) };
  }, { ...STALE, behindMs: 60_000 });

/** The map's outlines are simplified, by some 400 m: this close to the edge one doesn't tell. */
const EDGE_KM = 1;
/** Of the alerts for whole counties and zones, those whose outline on our map surely holds the place. */
export async function surelyHere(alerts: readonly WeatherAlert[], p: LatLon): Promise<WeatherAlert[]> {
  const { loadNws } = await import("./hazards");
  const shapes = new Map((await loadNws()).alerts.map((a) => [a.id, a.geometry]));
  return alerts.filter((a) => {
    const shape = a.geometry ? null : shapes.get(a.id);
    return shape && geometryContains(shape, p) && distanceToEdgeKm(shape, p) > EDGE_KM;
  });
}
