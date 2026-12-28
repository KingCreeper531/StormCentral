import { describe, expect, it } from "vitest";
import { apart, blend, EYES, lab, rgb, type Eyes } from "../radar/eyes.fixture";
import { NOAA_COLORS, NOAA_FROM } from "../radar/picture-colors";
import { FAMILIES } from "../radar/products";
import { safeColor } from "../radar/safe-colors";
import { RELIEF } from "./relief";
import { hillshadePaint } from "./shading";

/** Every color the ground can have: each height, from unlit to a slope facing all lights at the strongest shading. */
const lit = (hillshadePaint(1, "relief")["hillshade-highlight-color"] as string[]).at(-1)!.match(/[\d.]+/g)!.slice(0, 3).map(Number);
const GROUND = RELIEF.flatMap(([, color]) => [0, 0.5, 1].map((k) => blend(rgb(color), lit, k)));
const noaa = (dbz: number) => rgb(`#${NOAA_COLORS[(dbz - NOAA_FROM) / 5]}`);
const classic = (dbz: number) => rgb(FAMILIES.reflectivity.legend.find((s) => s.value === dbz)!.color);
/** The least the map's own setting for the radar's strength lets through of it (store/app-store). */
const OPACITY = 0.85;
const chroma = (color: readonly number[]) => Math.hypot(...lab(color, "usual").slice(1));

describe("the ground of a dark map in 3D", () => {
  it.each(Object.keys(EYES) as Eyes[])("is never taken for weak rain (%s eyes)", (eyes) => {
    for (const [name, color] of [["NOAA's", noaa], ["the color-blind safe", safeColor], ["the old archive's", classic]] as const)
      for (const dbz of [5, 10, 15, 20])
        for (const under of GROUND) {
          const rain = blend(under, color(dbz), OPACITY);
          const nearest = Math.min(...GROUND.map((g) => apart(g, rain, eyes)));
          expect(nearest, `${name} ${dbz} dBZ`).toBeGreaterThan(20);
        }
  });
  it("is darker than NOAA's weakest rain, and has no color at all", () => {
    for (const g of GROUND) {
      expect(lab(g, "usual")[0]).toBeLessThan(lab(noaa(5), "usual")[0]);
      expect(chroma(g)).toBeLessThan(1);
    }
  });
  it("gets lighter with the height, so that mountains show", () => {
    const light = RELIEF.map(([, color]) => lab(rgb(color), "usual")[0]);
    for (let i = 1; i < light.length; i++) expect(light[i]! - light[i - 1]!).toBeGreaterThan(3);
  });
});
