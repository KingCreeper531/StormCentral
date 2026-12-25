import { haversineKm, type LatLon } from "@/lib/geo";

/** A river gauge someone picked, and the place it was picked for. */
export interface GaugePick extends LatLon {
  id: string;
}

/** Places this close count as the same one: following you around town keeps the gauge. */
const SAME_PLACE_KM = 10;
const MOST_PICKS = 20;

/** The gauge picked for this place, if any. */
export function pickedGauge(picks: readonly GaugePick[], place: LatLon): string | null {
  const near = picks.map((p) => ({ id: p.id, km: haversineKm(p, place) })).filter((p) => p.km <= SAME_PLACE_KM);
  return near.sort((a, b) => a.km - b.km)[0]?.id ?? null;
}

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
