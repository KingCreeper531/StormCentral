import type { LatLon } from "../geo";
import { areaAt } from "./areas";
import { farUnknown, intlRadarsInView } from "./intl";

/** Whether no radar we have sees this place: neither NOAA's nor, where those are on the map (`intl`), another country's. */
export const noRadarSees = ({ lat, lon }: LatLon, intl: boolean) => areaAt({ lat, lon }) === null && !(intl && (farUnknown([lon, lat, lon, lat]) || intlRadarsInView([lon, lat, lon, lat]).length > 0));
