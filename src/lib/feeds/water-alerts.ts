import { alertCategory } from "../alerts";
import { HttpError } from "../api/http-error";
import type { WeatherAlert } from "../api/types";
import { distanceToGeometryKm, type LatLon } from "../geo";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, parseLatLon } from "./upstream";

/**
 * A small craft advisory or a gale warning is out for a zone at sea or on a Great Lake: a harbor town's own list never
 * has it (Monterey, Sausalito and Half Moon Bay on December 28, 2026), and whoever fishes there wasn't told. So for a
 * place on land near such water, what is out for the nearest of those zones with anything out.
 */
export interface WaterAlertsResponse {
  /** Without their outlines; empty too where there's no such water. On the water itself they're in the place's own list as well. */
  alerts: WeatherAlert[];
}

/** Five miles. */
const NEAR_KM = 8;
/** The outlines are simplified by up to a kilometer: this much farther than the nearest is the same zone. */
const SAME_KM = 0.5;
/** Older than this the list says nothing of now. */
const OLD_MS = 10 * 60_000;

/** At sea alone. A statement or low water says nothing of being out there; a storm's warning at sea is one of its own. */
const AT_SEA = (event: string) => event === "Special Marine Warning" || (alertCategory(event) === "marine" && !/Statement$|^Low Water/.test(event));

/** Whether any corner is near enough at all, before the sums: most of the country's outlines are far away. */
function maybeNear({ geometry }: WeatherAlert, p: LatLon): boolean {
  const [dy, dx] = [NEAR_KM / 110, NEAR_KM / (110 * Math.cos((p.lat * Math.PI) / 180))];
  let [w, e, s, n] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const poly of !geometry ? [] : geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
    for (const [lon, lat] of (poly[0] ?? []) as [number, number][]) [w, e, s, n] = [Math.min(w, lon), Math.max(e, lon), Math.min(s, lat), Math.max(n, lat)];
  return p.lon > w - dx && p.lon < e + dx && p.lat > s - dy && p.lat < n + dy;
}

export function waterAlertsNear(all: readonly WeatherAlert[], p: LatLon): WeatherAlert[] {
  const near = all.flatMap((a) => {
    if (!AT_SEA(a.event) || !a.geometry || !maybeNear(a, p)) return [];
    const km = distanceToGeometryKm(a.geometry, p);
    return km <= NEAR_KM ? [{ a, km }] : [];
  });
  const zones = near.filter(({ a }) => a.event !== "Special Marine Warning").map(({ km }) => km);
  const nearest = Math.min(...zones);
  return near
    .filter(({ a, km }) => a.event === "Special Marine Warning" || km <= nearest + SAME_KM)
    .map(({ a }) => ({ ...a, geometry: null }))
    .sort((a, b) => b.rank - a.rank);
}

/** `lat` & `lon`. On our server from the country's map, which it has for everybody; on a phone by one small question to the weather service's map. An error when nobody can say. */
export const waterAlertsFeed: Feed<WaterAlertsResponse> = {
  path: "/api/water-alerts",
  maxAge: 120,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const hazards = await import("./hazards");
    if (typeof window !== "undefined") return cached(`water-alerts:${p.lat},${p.lon}`, 120_000, async () => ({ alerts: waterAlertsNear(await hazards.wwaNear(p, NEAR_KM), p) }));
    const { alerts, missing, asOf } = await hazards.loadNws();
    // Not while many of its outlines are still coming in, as just after our server's start: that isn't "none".
    if (!missing || missing.length > alerts.length / 20 || (asOf && trueNow() - asOf > OLD_MS)) throw new HttpError("The map of warnings can't be had at the moment", 503);
    return { alerts: waterAlertsNear(alerts, p) };
  },
};
