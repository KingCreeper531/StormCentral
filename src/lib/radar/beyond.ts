/** What the radar page's layers don't reach: an empty layer mustn't pass for "nothing there". */
import type { LatLon } from "../geo";

/** Where the two lightning satellites hang, and how far their view goes from there, as their own files give it (`lat/lon_field_of_view_bounds`). */
const LIGHTNING_EYES = [-75, -137];
const VIEW_LAT = 57.6;
const VIEW_LON = 64.4;

/** Whether GOES's lightning mappers see a place. Not Alaska's north and middle, and not Guam. The view is taken as an oval inside those limits, so on the careful side in its corners. */
export const seesLightning = ({ lat, lon }: LatLon): boolean =>
  LIGHTNING_EYES.some((at) => {
    const dLon = lon - at - 360 * Math.round((lon - at) / 360);
    return (lat / VIEW_LAT) ** 2 + (dLon / VIEW_LON) ** 2 <= 1;
  });

/** The western Pacific north of the equator, where storms are typhoons: the National Hurricane Center's list ends at 180°. */
export const inTyphoonWaters = ({ lat, lon }: LatLon): boolean => lat > 0 && lat < 50 && lon > 100 && lon <= 180;
