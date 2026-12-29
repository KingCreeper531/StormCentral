import { hasEnded, STALE_MS } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { warnedByCanada } from "../canada";
import { distanceToGeometryKm, geometryContains, type LatLon } from "../geo";
import { isOver, slabLevel } from "../warning-advice";
import type { SavedPlace } from "./types";

/** A place's list, with whether it may lack a warning. */
export type WarnedList = Pick<AlertsResponse, "alerts" | "partial" | "unread" | "old" | "listChanged">;

/** BESIDE_KM in lib/none-out, whose rule this is (`beside`): not taken from there, or every page's first load would grow by it. */
export const BESIDE_KM = 2;
/** Of the country's warnings, one to act on that begins right beside the place: its edge is drawn by hand. */
export function hasBeside(country: readonly WeatherAlert[], own: readonly WeatherAlert[], place: LatLon, now: number): boolean {
  const known = new Set([...own.map((a) => a.id), ...[...own, ...country].flatMap((a) => a.references ?? [])]);
  return country.some((a) => a.geometry && slabLevel(a) && !known.has(a.id) && !isOver(a) && !hasEnded(a, now) && !geometryContains(a.geometry, place) && distanceToGeometryKm(a.geometry, place) <= BESIDE_KM);
}

/** Whether a warning that isn't in it isn't out: it has nothing nobody can read, lacks nothing, and isn't an old one that stands in. */
export const saysAll = ({ partial, unread, old = 0 }: WarnedList) => !partial && !unread && old * 1000 <= STALE_MS;

interface Asks {
  fetchAlerts?(lat: number, lon: number): Promise<WeatherAlert[]>;
  fetchWarned?(lat: number, lon: number): Promise<WarnedList>;
  /** The country's warnings, where they're here anyway: nobody is asked for them. */
  country?(): readonly WeatherAlert[];
  now?(): number;
}

/**
 * What whoever warns at a place answers. `says`: "all" that is on, "some" when nobody can say whether another is (`list`
 * null: no answer at all), "nobody" where nobody warns.
 */
export async function askList(place: SavedPlace, io: Asks): Promise<{ list: WarnedList | null; says: "all" | "some" | "nobody" }> {
  try {
    const list = io.fetchWarned ? await io.fetchWarned(place.lat, place.lon) : { alerts: (await io.fetchAlerts?.(place.lat, place.lon)) ?? [] };
    return { list, says: saysAll(list) ? "all" : "some" };
  } catch (err) {
    const refused = (err as { status?: number }).status === 400 || /\bHTTP 400\b/.test(String(err));
    return { list: null, says: refused && (io.fetchWarned || !warnedByCanada(place, null)) ? "nobody" : "some" };
  }
}

/**
 * The place's list for what promises a good hour or a dry day: null when nobody can say whether a warning is on, or one is
 * right beside the place. Where
 * nobody warns at all, none is known, as on the page. The check for warnings itself goes on with any list.
 */
export const knownList = async (place: SavedPlace, io: Asks): Promise<WeatherAlert[] | null> => (await listOrNobody(place, io)).alerts;

/** The same, and whether nobody we ask warns there. */
export async function listOrNobody(place: SavedPlace, io: Asks): Promise<{ alerts: WeatherAlert[] | null; nobody: boolean }> {
  const { list, says } = await askList(place, io);
  const alerts = list?.alerts ?? [];
  const unsure = says === "some" || (!!io.country && !!io.now && hasBeside(io.country(), alerts, place, io.now()));
  return { alerts: unsure ? null : alerts, nobody: says === "nobody" };
}
