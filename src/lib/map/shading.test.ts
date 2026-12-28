import { describe, expect, it } from "vitest";
import { groundOf, hillshadePaint, type Ground } from "./shading";

const GROUNDS: Ground[] = ["light", "dark", "photo", "relief"];
const ZOOMS = [5, 6, 7, 8, 9, 10, 11, 12];

/** Mean steepness (rise over run) at each of ZOOMS, worked out from the elevation tiles the map uses there. */
const REAL = {
  gardenCityKS: [0.005, 0.005, 0.005, 0.006, 0.01, 0.013, 0.011, 0.011],
  normanOK: [0.005, 0.008, 0.011, 0.017, 0.017, 0.018, 0.013, 0.013],
  ozarks: [0.011, 0.03, 0.075, 0.14, 0.188, 0.218, 0.23, 0.23],
  frontRange: [0.045, 0.093, 0.168, 0.294, 0.386, 0.438, 0.48, 0.48],
};

const alpha = (c: string) => Number(c.match(/([\d.]+)\)$/)![1]);

/** What MapLibre's shaders make of a slope facing `facing` degrees at a map zoom: how opaque the shading is there. */
function drawn(paint: Record<string, unknown>, slope: number, facing: number, zoom: number): number {
  const tile = Math.min(12, zoom + 1);
  const stops = (paint["hillshade-exaggeration"] as unknown[]).slice(3) as number[];
  let k = stops[1]!;
  for (let i = 2; i < stops.length; i += 2) {
    const [z0, v0, z1, v1] = [stops[i - 2]!, stops[i - 1]!, stops[i]!, stops[i + 1]!];
    if (zoom >= z0) k = zoom >= z1 ? v1 : v0 + ((v1 - v0) * (zoom - z0)) / (z1 - z0);
  }
  const steep = slope * 2 ** ((15 - tile) * 0.3) * k * 2;
  // The ground falls towards `facing`: east is +x, south is +y.
  const dx = -steep * Math.sin((facing * Math.PI) / 180);
  const dy = steep * Math.cos((facing * Math.PI) / 180);
  const from = paint["hillshade-illumination-direction"] as number[];
  const heights = paint["hillshade-illumination-altitude"] as number[];
  let sum = 0;
  from.forEach((dir, i) => {
    const alt = (heights[i]! * Math.PI) / 180;
    const az = (dir * Math.PI) / 180;
    const cos = (Math.sin(alt) - (dy * -Math.cos(az) * Math.cos(alt) - dx * -Math.sin(az) * Math.cos(alt))) / Math.sqrt(1 + steep * steep);
    const shade = Math.min(1, Math.max(0, cos));
    const color = (paint[shade > 0.5 ? "hillshade-highlight-color" : "hillshade-shadow-color"] as string[])[i]!;
    sum += (Math.abs(2 * shade - 1) * alpha(color)) / from.length;
  });
  return sum;
}
const AROUND = Array.from({ length: 24 }, (_, i) => i * 15);
/** Over slopes facing every way. */
const mean = (paint: Record<string, unknown>, slope: number, zoom: number) => AROUND.reduce((a, f) => a + drawn(paint, slope, f, zoom), 0) / AROUND.length;

describe("hillshadePaint", () => {
  it("leaves flat ground as the map draws it, at every zoom and strength", () => {
    for (const ground of GROUNDS)
      for (const strength of [0.3, 0.5, 0.8, 1])
        ZOOMS.forEach((z, i) => {
          for (const place of [REAL.gardenCityKS, REAL.normanOK]) expect(mean(hillshadePaint(strength, ground), place[i]!, z), `${ground} ${strength} zoom ${z}`).toBeLessThan(0.012);
        });
  });

  it("shows hills, and mountains more, at every zoom", () => {
    for (const ground of GROUNDS)
      ZOOMS.forEach((z, i) => {
        const paint = hillshadePaint(0.5, ground);
        const hills = mean(paint, REAL.ozarks[i]!, z);
        const mountains = mean(paint, REAL.frontRange[i]!, z);
        if (z >= 7) expect(hills, `${ground} hills at zoom ${z}`).toBeGreaterThan(0.04);
        expect(mountains, `${ground} mountains at zoom ${z}`).toBeGreaterThan(0.08);
        expect(mountains).toBeGreaterThan(1.3 * hills);
      });
  });

  it("gets stronger with the setting, and is nothing at 0", () => {
    const at = (s: number) => mean(hillshadePaint(s, "light"), 0.3, 8);
    expect(at(0)).toBeCloseTo(0, 9);
    expect(at(0.3)).toBeGreaterThan(0.05);
    expect(at(0.6)).toBeGreaterThan(at(0.3));
    expect(at(1)).toBeGreaterThan(at(0.6));
    expect(hillshadePaint(9, "light")).toEqual(hillshadePaint(1, "light"));
  });

  it("darkens a light map, lights up a dark one, and does both over imagery", () => {
    const uses = (ground: Ground, which: string) => (hillshadePaint(0.5, ground)[`hillshade-${which}-color`] as string[]).some((c) => alpha(c) > 0);
    expect([uses("light", "shadow"), uses("light", "highlight")]).toEqual([true, false]);
    expect([uses("dark", "shadow"), uses("dark", "highlight")]).toEqual([false, true]);
    expect([uses("photo", "shadow"), uses("photo", "highlight")]).toEqual([true, true]);
  });
});

describe("groundOf", () => {
  it("follows the imagery, then the land colour, then the basemap", () => {
    expect(groundOf({ satellite: true, land: "#030406", dark: true })).toBe("photo");
    expect(groundOf({ satellite: false, land: null, dark: true })).toBe("dark");
    expect(groundOf({ satellite: false, land: null, dark: false })).toBe("light");
    expect(groundOf({ satellite: false, land: "#f3eee3", dark: true })).toBe("light");
    expect(groundOf({ satellite: false, land: "#111827", dark: false })).toBe("dark");
  });
});
