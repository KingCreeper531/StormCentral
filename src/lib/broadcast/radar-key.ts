/**
 * The radar's own colours for the small key on air, with a word for the least
 * and the most. The two sources paint reflectivity in different colours: IEM
 * the usual ones, NOAA's own maps softer ones.
 */
import type { Translator } from "../i18n/core";
import { FAMILIES, type ProductFamily } from "../radar/products";

export interface RadarKey {
  colors: readonly string[];
  /** Under or beside the colours, at the start, from `at` on (0 to 1), and at the end. */
  low: string;
  mid?: { text: string; at: number };
  high: string;
}

/** NOAA's reflectivity colours (nowCOAST and the MRMS mosaic), 5 to 70 dBZ in the same steps as ours. */
const NOAA_REFLECTIVITY = ["#6a7fb4", "#5883b4", "#5c96c0", "#62c1bd", "#44d674", "#1db722", "#1f711a", "#8aa015", "#fccc12", "#fc8912", "#f23412", "#b5120c", "#e21fd0", "#9854c6"] as const;

export function radarKey(family: ProductFamily, source: "iem" | "noaa", t: Translator): RadarKey {
  // Up to 70 dBZ: the white of 75 is next to never on a radar picture, and reads as a gap at the end of so short a key.
  const own = FAMILIES[family].legend.map((s) => s.color);
  const colors = family !== "reflectivity" ? own : source === "noaa" ? NOAA_REFLECTIVITY : own.slice(0, NOAA_REFLECTIVITY.length);
  switch (family) {
    case "reflectivity":
      // "Light" and "Hail" alone are other things to the translations.
      return { colors, low: t.lang === "en" ? "Light" : t("Light on radar"), mid: { text: t("Heavy"), at: 0.62 }, high: t("Hail") };
    case "velocity":
    case "srv":
      return { colors, low: t("Toward the radar"), high: t("Away") };
    case "cc":
      return { colors, low: t("Debris"), high: t("Rain") };
    case "zdr":
      return { colors, low: t("Round"), high: t("Flat") };
    default:
      return { colors, low: "", high: "" };
  }
}
