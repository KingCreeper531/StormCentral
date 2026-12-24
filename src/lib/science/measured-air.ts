import type { LatLon } from "../geo";

/** What a station near a place measures (feeds/air-stations.ts), and which of it the page leads with. Never an average and never a changed value: one station's own figure. */
export const POLLUTANTS = ["pm25", "o3", "pm10", "no2"] as const;
export type Pollutant = (typeof POLLUTANTS)[number];
/** As they stand in a sentence. */
export const POLLUTANT_NAMES: Record<Pollutant, string> = { pm25: "fine particles (PM2.5)", o3: "ozone", pm10: "coarse particles (PM10)", no2: "nitrogen dioxide (NO₂)" };

/** The EPA's index for one pollutant, and the hour it is for: when that begins, epoch seconds. */
export interface Index {
  aqi: number;
  from: number;
}

export interface AirStation extends LatLon {
  id: string;
  name: string;
  /** Whose station it is, as AirNow names them. */
  agency: string;
  km: number;
  values: Partial<Record<Pollutant, Index>>;
}

export interface AirStationsResponse {
  /** Within `NEAR_KM`, the nearest first; null where nobody was asked (the Android app, which has no server). */
  stations: AirStation[] | null;
}

/** 25 miles. */
export const NEAR_KM = 40.2;
/** An index counts for this long after its hour is over. */
const OLDEST_S = 3 * 3600;

export interface Measured extends Index {
  pollutant: Pollutant;
  station: AirStation;
  /** The nearest index for fine particles: what smoke and most bad air in winter is. Without them the rest can't call the air good. */
  fine: (Index & { station: AirStation }) | null;
  /** The same pollutant at up to two more stations nearby. */
  others: { station: AirStation; aqi: number; from: number }[];
}

const fresh = (v: Index | undefined, now: number): v is Index => !!v && v.from * 1000 <= now && now / 1000 - (v.from + 3600) <= OLDEST_S;

/**
 * Of every pollutant what the nearest station that measures it says, and the highest of those: the index is the worst
 * pollutant's, and the nearest station may only have one that is low while another is high a mile further.
 */
export function measuredAir(stations: readonly AirStation[] | null | undefined, now: number): Measured | null {
  const near = (stations ?? []).filter((s) => s.km <= NEAR_KM).sort((a, b) => a.km - b.km);
  const of = (p: Pollutant) => near.filter((s) => fresh(s.values[p], now));
  const nearest = POLLUTANTS.flatMap((pollutant) => {
    const station = of(pollutant)[0];
    return station ? [{ pollutant, station, ...station.values[pollutant]! }] : [];
  });
  if (!nearest.length) return null;
  const top = nearest.reduce((a, b) => (b.aqi > a.aqi ? b : a));
  const others = of(top.pollutant).filter((s) => s !== top.station).slice(0, 2).map((station) => ({ station, ...station.values[top.pollutant]! }));
  return { ...top, fine: nearest.find((x) => x.pollutant === "pm25") ?? null, others };
}

/** What the page leads with. Without fine particles measured nearby only something worse than the model says. */
export const leading = (m: Measured | null, model: number | null | undefined): Measured | null => (m && (m.fine || model == null || m.aqi > model) ? m : null);

/** How much of the difference between station and model counts for this hour, and for how many hours it fades. */
const SHARE = 0.8;
const FADES_H = 24;

/**
 * The model's hours moved by how far off it was where a station measured: this hour is the station's own, the next ones
 * have four fifths of the difference, less with each, and after a day none. Our own estimate, not AirNow's. Tested on
 * eight weeks with smoke and without (research/air-forecast): on average closer to the stations in the first day of all.
 */
export function movedAhead(times: readonly number[], model: readonly (number | null)[], m: Measured | null, now: number): (number | null)[] {
  const then = m ? model[times.indexOf(m.from)] : null;
  if (!m?.fine || then == null) return [...model];
  return model.map((v, i) => {
    const ahead = (times[i]! * 1000 - now) / 3_600_000;
    if (v == null || ahead <= -1 || ahead >= FADES_H) return v;
    if (ahead <= 0) return m.aqi;
    return Math.min(500, Math.max(0, v + SHARE * (1 - ahead / FADES_H) * (m.aqi - then)));
  });
}
