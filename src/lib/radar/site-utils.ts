import type { FeatureCollection, Point } from "geojson";
import { haversineKm, type LatLon } from "../geo";
import { NEXRAD_SITES } from "./sites";

export interface RadarSite {
  icao: string;
  place: string;
  state: string;
  lat: number;
  lon: number;
}

export const RADAR_SITES: readonly RadarSite[] = NEXRAD_SITES.map(([icao, place, state, lat, lon]) => ({
  icao,
  place,
  state,
  lat,
  lon,
}));

const BY_ID = new Map(RADAR_SITES.map((s) => [s.icao, s]));

export const getSite = (icao: string | null | undefined) => (icao ? BY_ID.get(icao.toUpperCase()) : undefined);

/** A radar by its id, or by the storm feed's short one ("GLD" is KGLD at Goodland). */
export const radarSite = (id: string) => [id, `K${id}`, `P${id}`, `T${id}`].map(getSite).find(Boolean);

/** Where a radar's antenna stands. Its own files say so only since 2008: the reader of a file takes this for the older ones. */
export function antennaOf(id: string) {
  const site = radarSite(id);
  return site && { lat: site.lat, lon: site.lon, heightM: NEXRAD_SITES.find((s) => s[0] === site.icao)?.[5] };
}

/** The town a radar is called after; the id where we don't know it. */
export const radarTown = (id: string) => radarSite(id)?.place ?? id;

export function nearestSites(p: LatLon, n = 1): (RadarSite & { distanceKm: number })[] {
  return RADAR_SITES.map((s) => ({ ...s, distanceKm: haversineKm(p, s) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, n);
}

export function sitesGeoJson(): FeatureCollection<Point, { icao: string; label: string }> {
  return {
    type: "FeatureCollection",
    features: RADAR_SITES.map((s) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [s.lon, s.lat] },
      properties: { icao: s.icao, label: `${s.icao}` },
    })),
  };
}
