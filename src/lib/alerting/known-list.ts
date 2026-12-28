import { STALE_MS } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { warnedByCanada } from "../canada";
import type { SavedPlace } from "./types";

/** A place's list, with whether it may lack a warning. */
export type WarnedList = Pick<AlertsResponse, "alerts" | "partial" | "unread" | "old">;

/** Whether a warning that isn't in it isn't out: it has nothing nobody can read, lacks nothing, and isn't an old one that stands in. */
const saysAll = ({ partial, unread, old = 0 }: WarnedList) => !partial && !unread && old * 1000 <= STALE_MS;

interface Asks {
  fetchAlerts?(lat: number, lon: number): Promise<WeatherAlert[]>;
  fetchWarned?(lat: number, lon: number): Promise<WarnedList>;
}

/**
 * The place's list, by whoever warns there, for what promises a good hour or a dry day: null when nobody can say whether a
 * warning is on. Where nobody warns at all, none is known, as on the page. The check for warnings itself goes on with any list.
 */
export async function knownList(place: SavedPlace, io: Asks): Promise<WeatherAlert[] | null> {
  try {
    const list = io.fetchWarned ? await io.fetchWarned(place.lat, place.lon) : { alerts: (await io.fetchAlerts?.(place.lat, place.lon)) ?? [] };
    return saysAll(list) ? list.alerts : null;
  } catch (err) {
    const refused = (err as { status?: number }).status === 400 || /\bHTTP 400\b/.test(String(err));
    return refused && (io.fetchWarned || !warnedByCanada(place, null)) ? [] : null;
  }
}
