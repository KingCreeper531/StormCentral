import { haversineKm, type LatLon } from "@/lib/geo";

/** A river gauge someone picked, and the place it was picked for. */
export interface GaugePick extends LatLon {
  id: string;
}

/** Places this close count as the same one: following you around town keeps the gauge. */
export const SAME_PLACE_KM = 10;
const MOST_PICKS = 20;

/** The picks with this one for this place in front; the oldest go. */
export function pickGauge(picks: readonly GaugePick[], place: LatLon, id: string): GaugePick[] {
  return [{ id, lat: place.lat, lon: place.lon }, ...picks.filter((p) => haversineKm(p, place) > SAME_PLACE_KM)].slice(0, MOST_PICKS);
}

/** Saved picks that are still whole. */
export function cleanGaugePicks(raw: unknown): GaugePick[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is GaugePick => !!p && typeof p === "object" && typeof (p as GaugePick).id === "string" && Number.isFinite((p as GaugePick).lat) && Number.isFinite((p as GaugePick).lon))
    .map(({ id, lat, lon }) => ({ id: id.slice(0, 40), lat, lon }))
    .slice(0, MOST_PICKS);
}
