/** What only somebody with a place in Canada needs, apart from ./canada, which every page starts with. */
import type { WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";
import { shortHash } from "./short-hash";

/** Environment Canada's own page for a place, as its city forecasts link to it. */
export const canadaPage = (lang: CanadaLang, { lat, lon }: LatLon): string => `https://${lang === "fr" ? "meteo.gc.ca/fr" : "weather.gc.ca/en"}/location/index.html?coords=${lat.toFixed(2)},${lon.toFixed(2)}`;

/** The terms Environment Canada's data comes with. */
export const CANADA_LICENCE = "https://eccc-msc.github.io/open-data/en/licence/";

/** The languages Environment Canada writes in. */
export type CanadaLang = "en" | "fr";

/** An alert's name, regions and text in Environment Canada's own French. */
export interface CanadaFrench {
  name: string;
  areaDesc: string;
  text: string;
}

/** Which version of an alert is on the screen: when it was sent, for where, and every word of it. */
export const canadaVersion = (a: Pick<WeatherAlert, "sent" | "areaDesc" | "description">): string => shortHash([a.sent, a.areaDesc, a.description].join("|"));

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
