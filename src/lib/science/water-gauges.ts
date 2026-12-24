/** Measured water temperatures around a place (feeds/water-temps.ts), and which one the page takes. */
export type WaterKind = "river" | "lake" | "salt";

export interface WaterGauge {
  id: string;
  name: string;
  /** By its name; null when that doesn't tell. */
  kind: WaterKind | null;
  km: number;
  tempC: number;
  /** When it was measured, epoch ms. */
  at: number;
}

export interface WaterTempsResponse {
  gauges: WaterGauge[];
  /** Where near the place a gauge sends a temperature that isn't to be believed: broken, a well, or too little known. */
  leftOut?: [lat: number, lon: number][];
}

/** 40 miles: that far, another gauge was still closer than the estimate from the air (research/water-temperature, research/water-gauges). */
export const WATER_KM = 65;
/** One of the place's own kind of water goes before a nearer one up to here. */
const OWN_KIND_KM = 25;
/** Water changes slowly: a value this old still says what it's like. */
export const OLDEST_MS = 6 * 3_600_000;

/** What a place's own name says of its water: "Lake Tahoe, CA", "Virginia Beach, VA". A town may only be called so: then it changes little. */
export function waterOf(place: string): WaterKind | null {
  const name = place.split(",")[0]!;
  return /\b(lake|reservoir|lago)\b/i.test(name) ? "lake" : /\b(beach|harbor|pier|ocean|playa)\b/i.test(name) ? "salt" : null;
}

/** The nearest, or one of the same kind of water when that's known and one is near. */
export function waterGauge(gauges: readonly WaterGauge[] | undefined, place: string, now: number): WaterGauge | null {
  const near = (gauges ?? []).filter((g) => g.km <= WATER_KM && now - g.at <= OLDEST_MS).sort((a, b) => a.km - b.km);
  const own = waterOf(place);
  return near.find((g) => own && g.kind === own && g.km <= OWN_KIND_KM) ?? near[0] ?? null;
}
