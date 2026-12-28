import { getJson } from "../api/http";
import type { LatLon } from "../geo";
import { COUNTY_NAMES_URL, countyFeatures, type CountyFile, nearestIn } from "./county-names";

/** For lists of warnings: which county of one is the nearest. Its code and the counties come only where a warning is near and has several. */
export async function loadNearestCounty(): Promise<(areaDesc: string, at: LatLon) => string | null> {
  const counties = countyFeatures(await getJson<CountyFile>(COUNTY_NAMES_URL));
  return (areaDesc, at) => nearestIn(areaDesc, counties, at);
}
