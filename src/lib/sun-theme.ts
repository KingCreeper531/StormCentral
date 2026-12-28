/** For themes that follow the sun. Loads only with one: before the first paint lib/theme-boot has worked it out already. */
import { sunPosition } from "@/lib/astro/sun";
import type { Theme } from "./theme";

/** The sun's height (degrees) above which a theme that follows it is light: civil twilight still counts as day. */
export const LIGHT_ABOVE = -6;

/** Light or dark for a theme that follows the sun, at a place. */
export const sunTheme = (at: number, lat: number, lon: number): Theme => (sunPosition(new Date(at), lat, lon).altitude > LIGHT_ABOVE ? "light" : "dark");
