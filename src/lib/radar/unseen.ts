import type { LatLon } from "../geo";
import { areaAt } from "./areas";
import { farUnknown, intlRadarsInView } from "./intl";

/** Whether no radar we have sees this place: neither NOAA's nor, where those are on the map (`intl`), another country's. */
export const noRadarSees = ({ lat, lon }: LatLon, intl: boolean) => areaAt({ lat, lon }) === null && !(intl && (farUnknown([lon, lat, lon, lat]) || intlRadarsInView([lon, lat, lon, lat]).length > 0));

/** What somebody looks at on a map: their place while it's on it, else the middle. */
export function lookedAt(loc: LatLon, view: { west: number; east: number; south: number; north: number } | null | undefined): { inView: boolean; eye: LatLon } {
  if (!view) return { inView: false, eye: loc };
  const inView = loc.lon >= view.west && loc.lon <= view.east && loc.lat >= view.south && loc.lat <= view.north;
  const lon = (view.west + view.east) / 2;
  return { inView, eye: inView ? loc : { lat: (view.south + view.north) / 2, lon: lon - 360 * Math.round(lon / 360) } };
}
