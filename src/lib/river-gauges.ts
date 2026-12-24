import { haversineKm, type LatLon } from "@/lib/geo";
import type { HeightUnit } from "@/lib/weather/units";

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

const number = (v: number, digits: number, locale?: string) => v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const sign = (v: number) => (v >= 0 ? "+" : "−");

/** Flow in cubic feet a second, as the gauge sends it, or in cubic metres with heights in metres. */
export function riverFlow(cfs: number, unit: HeightUnit): { value: number; unit: string } {
  return unit === "m" ? { value: cfs * 0.0283168466, unit: "m³/s" } : { value: cfs, unit: "ft³/s" };
}

export function flowText(cfs: number, unit: HeightUnit, locale?: string): string {
  const f = riverFlow(cfs, unit);
  // A creek is a fraction of a cubic metre.
  return `${number(f.value, unit === "m" && f.value < 10 ? (f.value < 1 ? 2 : 1) : 0, locale)}\u00a0${f.unit}`;
}

/** The water's height on the gauge, in feet as it comes, or in metres. `change` puts a sign on it. */
export function stageText(feet: number, unit: HeightUnit, locale?: string, change = false): string {
  const v = unit === "m" ? feet * 0.3048 : feet;
  return `${change ? sign(v) : ""}${number(change ? Math.abs(v) : v, 2, locale)}\u00a0${unit}`;
}
