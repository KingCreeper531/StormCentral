import type { WeatherAlert } from "../api/types";
import { type BBox, geometryContains } from "../geo";
import type { Translator } from "../i18n/core";
import { CROSSINGS_FILE } from "./crossings-file";
import { listOnce } from "./list";

/** A road that goes under water in floods, by the bridge inspectors' rating (scripts/make-crossings.py). */
export interface Crossing {
  lon: number;
  lat: number;
  road: string;
  creek: string;
  /** Rated as going under more often than every 3 years; the others about once in 3 to 10 years, or their rating leaves it open. */
  often: boolean;
}

export const CROSSINGS_ZOOM = 11;

/** The whole country's list, 50 KB on the line. */
export const loadCrossings = listOnce<[number, number, string, string, 0 | 1], Crossing>(CROSSINGS_FILE, ([lon, lat, road, creek, often]) => ({ lon, lat, road, creek, often: !!often }));

export const inBox = (c: { lon: number; lat: number }, b: BBox) => c.lon >= b.west && c.lon <= b.east && c.lat >= b.south && c.lat <= b.north;

/** Those in view that lie in an open flood warning or watch. */
export const inFloods = (all: readonly Crossing[], floods: readonly Pick<WeatherAlert, "geometry">[], view: BBox) => all.filter((c) => inBox(c, view) && floods.some((a) => geometryContains(a.geometry, c)));

/** "Often under water: Basse Rd at Olmos Creek", as far as the list has the names. */
export function crossingWords(c: Crossing, t: Translator): string {
  const place = c.road && c.creek ? t("{road} at {creek}", { road: c.road, creek: c.creek }) : c.road || (c.creek ? t("a road at {creek}", { creek: c.creek }) : t("this crossing"));
  return c.often ? t("Often under water: {place}", { place }) : t("Goes under water in some floods: {place}", { place });
}
