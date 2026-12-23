/**
 * The radar's own colours for the small key on air, with a word for the least
 * and the most. They follow the picture that's on screen, by where its tiles
 * come from: NOAA's maps, IEM's super-res pictures (N0Q, N0B) and the HRRR's
 * future radar are painted in the National Weather Service's newer, softer
 * colours, and only IEM's older ones (N0R, the national picture before about
 * 2010) in the bright classic ones that the radar page's legend shows.
 */
import type { Translator } from "../i18n/core";
import { NOAA_VELOCITY } from "../pro/scales";
import { FAMILIES, type ProductFamily } from "../radar/products";

export interface RadarKey {
  colors: readonly string[];
  /** Under or beside the colours, at the start, from `at` on (0 to 1), and at the end. */
  low: string;
  mid?: { text: string; at: number };
  high: string;
}

/** 5 to 70 dBZ in steps of 5, each at its middle, read from IEM's own N0Q legend (mesonet.agron.iastate.edu/GIS/legends/N0Q.gif). NOAA's is the same within a step's width. */
const SOFT_REFLECTIVITY = ["#536aa3", "#4d7db2", "#67c9e0", "#11d518", "#0da212", "#0a770d", "#6f9207", "#ffce00", "#ff9900", "#dc0000", "#8d0000", "#ffbeff", "#ed36ef", "#8300e8"] as const;

/** Towards the radar to away from it, as IEM's 16-level velocity pictures (N0S, N0V) have them. */
const CLASSIC_VELOCITY = ["#02fc02", "#01e401", "#01c501", "#07ac04", "#068f03", "#7c977b", "#987777", "#a20000", "#b90000", "#d80000", "#ef0000", "#fe0000"] as const;

/** From 65 kt towards the radar to 65 kt away. */
const SUPER_RES_VELOCITY = Array.from({ length: 14 }, (_, i) => -65 + i * 10).map((kt) => NOAA_VELOCITY.stops.reduce((a, b) => (Math.abs(b.value - kt) < Math.abs(a.value - kt) ? b : a)).color);

function colorsOf(family: ProductFamily, tileUrl: string | null): readonly string[] {
  // "ridge::USCOMP-N0R-200505122200": the last letter is the kind of picture.
  const letter = /ridge::[A-Z0-9]+-[A-Z0-9]{2}([A-Z])-/.exec(tileUrl ?? "")?.[1];
  switch (family) {
    case "reflectivity":
      // Up to 70 dBZ: the white of 75 is next to never on a radar picture, and reads as a gap at the end of so short a key.
      return letter === "R" ? FAMILIES.reflectivity.legend.slice(0, SOFT_REFLECTIVITY.length).map((s) => s.color) : SOFT_REFLECTIVITY;
    case "velocity":
      return letter === "V" ? CLASSIC_VELOCITY : SUPER_RES_VELOCITY;
    case "srv":
      return CLASSIC_VELOCITY;
    default:
      return FAMILIES[family].legend.map((s) => s.color);
  }
}

/** The key for a radar view and the tiles on screen (null while there are none). */
export function radarKey(family: ProductFamily, tileUrl: string | null, t: Translator): RadarKey {
  const colors = colorsOf(family, tileUrl);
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
