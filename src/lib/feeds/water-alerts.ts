import { endsAt } from "../alerting/told";
import { alertCategory } from "../alerts";
import { HttpError } from "../api/http-error";
import type { WeatherAlert } from "../api/types";
import { distanceToGeometryKm, type LatLon } from "../geo";
import { seaNear } from "../sea-near";
import { SEA_OFFICES } from "../sea-offices-data";
import { knownIn48 } from "../us-outline";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, parseLatLon } from "./upstream";

/**
 * A small craft advisory or a gale warning is out for a zone at sea or on a Great Lake: a harbor town's own list never
 * has it (Monterey, Sausalito and Half Moon Bay on December 28, 2026), and whoever fishes there wasn't told. So for a
 * place on land near such water, what is out for the nearest of those zones with anything out, and what is worse or lasts longer behind it.
 */
export interface WaterAlertsResponse {
  /** Without their outlines; empty too where there's no such water. On the water itself they're in the place's own list as well. */
  alerts: WeatherAlert[];
  /** Which of them (ids) are out for a zone behind the nearest. */
  farther: string[];
  /** Whether Environment Canada's are in it: false when its list couldn't be had or is old, null where it has no area or looks after none now. */
  canada?: boolean | null;
  /** One for the water that may be this place's is out and can't be placed yet. */
  partial?: true;
}

/** Five miles. */
const NEAR_KM = 8;
/** The outlines are simplified by up to a kilometer: this much farther than the nearest is the same zone. */
const SAME_KM = 0.5;
/** Older than this the list says nothing of now. */
const OLD_MS = 10 * 60_000;
/** Theirs is asked for every five. */
const CANADA_OLD_MS = 15 * 60_000;
/** Its areas end farther from the towns: Vancouver's point lies 8.5 km from the Strait of Georgia's, Windsor's 10.4 from Lake St. Clair's. Only for places outside the 48 states: Heuvelton, New York, eight miles inland, would hear of a gale on the St. Lawrence. */
const CANADA_KM = 13;
/** Where its waters may be within five miles: the Great Lakes, and either coast from Maine and Puget Sound on. */
const byCanada = ({ lat, lon }: LatLon) => lat > 43.2 || (lat > 41.3 && lon > -84 && lon < -76);

/**
 * At sea: a kind of the sea's own, fog or smoke there, or a tropical storm's, which has one name for sea and land. That
 * one may be for the land next door as well, whose people are told to leave the water too; the place's own is said once.
 * A statement or low water says nothing of being out there; a thunderstorm at sea is a storm's own outline.
 */
const AT_SEA = ({ event, atSea }: Pick<WeatherAlert, "event" | "atSea">) => !!atSea || event === "Special Marine Warning" || /^(Tropical Storm|Hurricane|Typhoon) (Warning|Watch)$/.test(event) || (alertCategory(event) === "marine" && !/Statement$|^Low Water/.test(event));
/** How bad a warning at sea is; 0 for what is less than one. */
const badness = ({ event }: WeatherAlert) => (!/Warning$/.test(event) || /^(Strong Wind|Special Ice)/.test(event) ? 0 : /^(Hurricane|Typhoon)/.test(event) ? 3 : /^(Tropical )?Storm/.test(event) ? 2 : 1);

const begins = (a: WeatherAlert) => Date.parse(a.onset ?? "") || 0;
/** Without an end that can be read it goes on. */
const ends = (a: WeatherAlert) => endsAt(a) || Infinity;

/** Whether that office's waters may be near. One without waters warns the land, of a tropical storm for instance; without a name it may be anybody's. */
function warnsNear(office: string, { lat, lon }: LatLon): boolean {
  // Samoa's is "NSTU".
  const box = SEA_OFFICES[office] ?? SEA_OFFICES[office.slice(-3)];
  const x = (lon + 230) % 360;
  return !office || (!!box && x > box[0] - 0.3 && x < box[2] + 0.3 && lat > box[1] - 0.1 && lat < box[3] + 0.1);
}

/** Whether any corner is near enough at all, before the sums: most of the country's outlines are far away. */
function maybeNear({ geometry }: WeatherAlert, p: LatLon): boolean {
  const [dy, dx] = [NEAR_KM / 110, NEAR_KM / (110 * Math.cos((p.lat * Math.PI) / 180))];
  let [w, e, s, n] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const poly of !geometry ? [] : geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
    for (const [lon, lat] of (poly[0] ?? []) as [number, number][]) [w, e, s, n] = [Math.min(w, lon), Math.max(e, lon), Math.min(s, lat), Math.max(n, lat)];
  return p.lon > w - dx && p.lon < e + dx && p.lat > s - dy && p.lat < n + dy;
}

/** Of the nearest zone with anything out, and of those farther out within the five miles each warning or watch that is worse or goes on when the nearest one's doesn't: a boat crosses into it. */
export function waterAlertsNear(all: readonly WeatherAlert[], p: LatLon, canadas: { a: WeatherAlert; km: number }[] = []): WaterAlertsResponse {
  // Beside a county line inland a tropical storm's would be near as well.
  if (!seaNear(p)) return { alerts: [], farther: [] };
  const near = canadas.concat(all.flatMap((a) => {
    if (!AT_SEA(a) || !a.geometry || !maybeNear(a, p)) return [];
    const km = distanceToGeometryKm(a.geometry, p);
    return km <= NEAR_KM ? [{ a, km }] : [];
  }));
  const [storms, zones] = [near.filter(({ a }) => a.event === "Special Marine Warning"), near.filter(({ a }) => a.event !== "Special Marine Warning")];
  const nearest = Math.min(...zones.map(({ km }) => km)) + SAME_KM;
  const here = zones.filter(({ km }) => km <= nearest).map(({ a }) => a);
  // Of two as bad the one that lasts longer comes first, and is named; one of Canada's, without times, after those that have an end.
  const gravest = (a: WeatherAlert, b: WeatherAlert) => badness(b) - badness(a) || known(b) - known(a);
  const known = (a: WeatherAlert) => (ends(a) === Infinity ? 0 : ends(a));
  const farther: WeatherAlert[] = [];
  for (const a of zones.filter(({ a, km }) => km > nearest && (badness(a) > 0 || / Watch$/.test(a.event))).map(({ a }) => a).sort(gravest)) {
    // Not when one that is said is as bad for as long. Canada's have no times: beside one as bad that goes on for a day they say nothing more.
    const covered = [...here, ...farther].some((b) => badness(b) >= badness(a) && (badness(b) > 0 || b.event === a.event) && begins(b) <= Math.max(begins(a), trueNow()) && ends(b) >= (ends(a) === Infinity ? trueNow() + 24 * 3_600_000 : ends(a)));
    if (!covered) farther.push(a);
  }
  return {
    alerts: [...storms.map(({ a }) => a), ...[...farther, ...here].sort(gravest)].map((a) => ({ ...a, geometry: null })),
    farther: farther.map((a) => a.id),
  };
}

/** With Environment Canada's, whose list is another: without it the weather service's still count. */
async function withCanada(all: readonly WeatherAlert[], p: LatLon): Promise<WaterAlertsResponse> {
  if (!seaNear(p) || !byCanada(p)) return waterAlertsNear(all, p);
  const { canadaWater, canadaNear } = await import("./canada-water");
  const km = (await knownIn48(p.lat, p.lon)) ? NEAR_KM : CANADA_KM;
  const list = await canadaWater(p, km).catch(() => null);
  if (!list || trueNow() - list.at > CANADA_OLD_MS) return { ...waterAlertsNear(all, p), canada: false };
  const { near, known } = canadaNear(list, p, km);
  return { ...waterAlertsNear(all, p, near), canada: known };
}

/** `lat` & `lon`. On our server from the country's map, which it has for everybody; on a phone by one small question to the weather service's map. An error when nobody can say. */
export const waterAlertsFeed: Feed<WaterAlertsResponse> = {
  path: "/api/water-alerts",
  maxAge: 120,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const hazards = await import("./hazards");
    if (typeof window !== "undefined") return cached(`water-alerts:${p.lat},${p.lon}`, 120_000, async () => withCanada(await hazards.wwaNear(p, NEAR_KM), p));
    const { alerts, missing, unseen, asOf } = await hazards.loadNws();
    if (!missing || (asOf && trueNow() - asOf > OLD_MS)) throw new HttpError("The map of warnings can't be had at the moment", 503);
    const answer = await withCanada(alerts, p);
    // One whose outline is still to come isn't "none"; of the land's, or another coast's, nothing need be said.
    return seaNear(p) && unseen?.some((a) => AT_SEA(a) && warnsNear(a.office, p)) ? { ...answer, partial: true } : answer;
  },
};
