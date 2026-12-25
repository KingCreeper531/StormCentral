import type { LatLon } from "./geo";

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

/** Environment Canada's own page for a place, as its city forecasts link to it. */
export const canadaPage = (lang: CanadaLang, { lat, lon }: LatLon): string => `https://${lang === "fr" ? "meteo.gc.ca/fr" : "weather.gc.ca/en"}/location/index.html?coords=${lat.toFixed(2)},${lon.toFixed(2)}`;

/** The terms Environment Canada's data comes with. */
export const CANADA_LICENCE = "https://eccc-msc.github.io/open-data/en/licence/";

/**
 * Whether Environment Canada warns for a place that the NWS doesn't cover. Its zone tells; until the forecast has named
 * that, where it lies: north of the US there's only Canada, less Greenland, and Saint-Pierre and Miquelon.
 */
export function warnedByCanada({ lat, lon }: LatLon, zone: string | null | undefined): boolean {
  if (zone) return isCanadianZone(zone);
  const greenland = lat > 74 ? lon > -74 : lat > 59 && lon > -61.5;
  const french = Math.abs(lat - 46.95) < 0.25 && Math.abs(lon + 56.3) < 0.2;
  return lat > 41.6 && lat < 83.5 && lon > -141.1 && lon < -52.5 && !greenland && !french;
}

/** The languages Environment Canada writes in. */
export type CanadaLang = "en" | "fr";

/** The one to read its warnings in: what was chosen, else the first of the device's languages that is one of them. */
export function canadaLangOf(chosen: CanadaLang | undefined, device: readonly string[]): CanadaLang {
  if (chosen) return chosen;
  const first = device.map((l) => l.toLowerCase().split(/[-_]/)[0]).find((l) => l === "fr" || l === "en");
  return first === "fr" ? "fr" : "en";
}

/** The zone a place's clocks keep, by province and where it lies, for the times in a warning. Close to a line between two zones it can be the neighbor's. */
export function canadaZone({ lat, lon }: LatLon, province: string | undefined): string {
  const zone = (() => {
    // "BC/YT": a region across the line.
    switch (province?.split("/")[0]) {
      case "NL": return lat > 51.6 && lon < -55.5 ? "Goose_Bay" : "St_Johns";
      case "NS": case "PE": return "Halifax";
      case "NB": return "Moncton";
      case "QC": return lon > -63.8 && lat < 48.2 ? "Halifax" : "Toronto"; // the Magdalen Islands keep Atlantic time
      case "ON": return lon < -90 ? "Winnipeg" : "Toronto";
      case "MB": return "Winnipeg";
      case "SK": return "Regina";
      case "AB": return "Edmonton";
      case "BC": return lon > -116.5 && lat < 51.5 ? "Edmonton" : lat > 55 && lon > -122.5 ? "Dawson_Creek" : "Vancouver";
      case "YT": return "Whitehorse";
      case "NT": return "Yellowknife";
      case "NU": return lon < -102 ? "Cambridge_Bay" : lon < -85 ? "Rankin_Inlet" : "Iqaluit";
    }
    return lon < -114 ? "Vancouver" : lon < -102 ? "Edmonton" : lon < -90 ? "Winnipeg" : lon < -67 ? "Toronto" : "Halifax";
  })();
  return `America/${zone}`;
}
