/** A river gauge in words. */
import type { RiverSite } from "@/lib/api/types";
import { haversineKm, type LatLon } from "@/lib/geo";
import type { HeightUnit } from "@/lib/weather/units";
import { type GaugePick, SAME_PLACE_KM } from "./river-gauges";

/** The gauge picked for this place, if any. */
export function pickedGauge(picks: readonly GaugePick[], place: LatLon): string | null {
  const near = picks.map((p) => ({ id: p.id, km: haversineKm(p, place) })).filter((p) => p.km <= SAME_PLACE_KM);
  return near.sort((a, b) => a.km - b.km)[0]?.id ?? null;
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

/** Another river's water this far off is still closer to this one's than an estimate from the air (research/water-temperature). */
const SAME_WATER_KM = 65;
/** °C. What is outside comes from a sensor that's broken or out of the water. */
const isWater = (c: number) => c >= -1 && c <= 40;

/** The gauge to take the water's temperature from: the chosen one, else the nearest that measures it. */
export function waterTempGauge(sites: readonly RiverSite[], chosen: RiverSite | null): (RiverSite & { waterTemp: NonNullable<RiverSite["waterTemp"]> }) | null {
  const has = (s: RiverSite | null): s is RiverSite & { waterTemp: NonNullable<RiverSite["waterTemp"]> } => !!s?.waterTemp && isWater(s.waterTemp.latest);
  if (has(chosen)) return chosen;
  return [...sites].sort((a, b) => a.distanceKm - b.distanceKm).filter((s) => s.distanceKm <= SAME_WATER_KM).find(has) ?? null;
}
