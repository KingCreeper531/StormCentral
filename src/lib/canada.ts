import type { WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";

/** Canada says by a color how bad it will be: that color's name, for the words, or null for one without. */
export const canadaColor = (a: Partial<Pick<WeatherAlert, "source" | "severity">>): "Red" | "Orange" | "Yellow" | null => (a.source === "eccc" && COLORS[a.severity!]) || null;
const COLORS: Record<string, "Red" | "Orange" | "Yellow" | undefined> = { Extreme: "Red", Severe: "Orange", Moderate: "Yellow" };

/** Canada's time zones. (Blanc-Sablon keeps Puerto Rico's time and isn't told apart.) */
const CANADA = new Set(
  "St_Johns Halifax Glace_Bay Moncton Goose_Bay Toronto Montreal Nipigon Thunder_Bay Iqaluit Pangnirtung Atikokan Coral_Harbour Winnipeg Rainy_River Resolute Rankin_Inlet Regina Swift_Current Edmonton Cambridge_Bay Yellowknife Inuvik Creston Dawson_Creek Fort_Nelson Whitehorse Dawson Vancouver"
    .split(" ")
    .map((z) => `America/${z}`),
);

export const isCanadianZone = (zone: string | null | undefined): boolean => !!zone && CANADA.has(zone);

/** Mexico's time zones. */
const MEXICO = new Set("Mexico_City Cancun Merida Monterrey Matamoros Chihuahua Ciudad_Juarez Ojinaga Mazatlan Bahia_Banderas Hermosillo Tijuana".split(" ").map((z) => `America/${z}`));
export const isMexicanZone = (zone: string | null | undefined): boolean => !!zone && MEXICO.has(zone);

/**
 * Whether Environment Canada warns for a place that the NWS doesn't cover. Its zone tells; until the forecast has named
 * that, where it lies: north of the US there's only Canada, less Greenland, and Saint-Pierre and Miquelon.
 */
export function warnedByCanada({ lat, lon }: LatLon, zone: string | null | undefined): boolean {
  if (zone) return isCanadianZone(zone);
  const greenland = lat > 74 ? lon > -74 : lat > 59 && lon > -61.5;
  const french = Math.abs(lat - 46.95) < 0.25 && Math.abs(lon + 56.3) < 0.2;
  return lat > 41.6 && lat < 83.5 && lon > -141.002 && lon < -52.5 && !greenland && !french;
}
