import { describe, expect, it } from "vitest";
import { HAZARD_COLORS } from "../alerts";
import { BUILTIN_PALETTES } from "../pro/palettes";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { apart, lab, rgb, type Eyes, type Rgb } from "./eyes.fixture";
import { FAMILIES } from "./products";
import measured from "../pro/noaa-colors.json";
import { scaleOf } from "./picture-colors";
import { recolor } from "./recolor";
import { legendOf, safeColor } from "./safe-colors";
import { apart, lab, rgb, type Eyes, type Rgb } from "../map/__fixtures__/apart";

const BLIND = ["protan", "deutan"] as const;
const RAIN = Array.from({ length: 12 }, (_, i) => 15 + i * 5);

describe("the colour-blind safe radar colours", () => {
  it("get lighter with every 10 dBZ, for every eye", () => {
    for (const eyes of ["usual", ...BLIND] as const)
      for (let v = 5; v <= 60; v += 5) {
        const [l, next] = [lab(safeColor(v), eyes)[0], lab(safeColor(v + 10), eyes)[0]];
        if (v + 10 <= 60) expect(next - l, `${v} dBZ, ${eyes}`).toBeGreaterThan(4);
        expect(apart(safeColor(v), safeColor(v + 10), eyes), `${v} dBZ, ${eyes}`).toBeGreaterThan(8);
      }
  });

  it("keep the act-now warnings' lines apart from rain of any strength, where the usual colours and Plasma don't", () => {
    const closest = (color: (v: number) => Rgb, warning: string, eyes: Eyes) => Math.min(...RAIN.map((v) => apart(color(v), rgb(HAZARD_COLORS[warning]!), eyes)));
    const usual = (v: number) => rgb(NOAA_REFLECTIVITY.stops.reduce((a, b) => (Math.abs(b.value - v) < Math.abs(a.value - v) ? b : a)).color);
    const plasma = (v: number) => rgb(BUILTIN_PALETTES.find((p) => p.id === "ref-plasma")!.stops.reduce((a, b) => (Math.abs(b.value - v) < Math.abs(a.value - v) ? b : a)).color);
    for (const eyes of BLIND) {
      for (const w of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]) expect(closest(safeColor, w, eyes), `${w}, ${eyes}`).toBeGreaterThan(20);
      expect(closest(plasma, "Severe Thunderstorm Warning", eyes)).toBeLessThan(12);
      expect(closest(usual, "Severe Thunderstorm Warning", eyes)).toBeLessThan(12);
    }
  });

  it("are in the legend, for reflectivity only", () => {
    expect(legendOf("reflectivity", "safe").map((s) => s.value)).toEqual(FAMILIES.reflectivity.legend.map((s) => s.value));
    expect(rgb(legendOf("reflectivity", "safe").find((s) => s.value === 50)!.color)).toEqual(safeColor(50));
    expect(legendOf("reflectivity", "classic")).toBe(FAMILIES.reflectivity.legend);
    expect(legendOf("velocity", "safe")).toBe(FAMILIES.velocity.legend);
  });

  it("aren't the usual legend's, which has the colours NOAA's pictures have at each value", () => {
    const legend = legendOf("reflectivity", "noaa");
    expect(legend.map((s) => s.value)).toEqual(FAMILIES.reflectivity.legend.map((s) => s.value));
    for (const { value, color } of legend) {
      const seen = (measured as Record<string, number[]>)[value];
      if (seen) seen.forEach((v, i) => expect(Math.abs(v - rgb(color)[i]!), `${value} dBZ`).toBeLessThanOrEqual(2));
    }
  });
});

describe("repainting a finished picture", () => {
  const paint = (hex: string, scale: "noaa" | "classic", alpha = 255) => {
    const px = new Uint8ClampedArray([...rgb(hex), alpha]);
    recolor(px, scale);
    return [...px];
  };

  it("reads each colour's value from the scale it was painted with", () => {
    // Every step of NOAA's own scale from light rain to hail.
    for (const { value, color } of NOAA_REFLECTIVITY.stops.filter((s) => s.value >= 5 && s.value <= 70)) {
      const got = paint(color, "noaa");
      expect(Math.max(...safeColor(value).map((c, i) => Math.abs(c - got[i]!))), `${value} dBZ`).toBeLessThan(8);
    }
    expect(paint("#fd0000", "classic").slice(0, 3)).toEqual(safeColor(50));
  });

  it("leaves see-through pixels alone, and faded ones as faded", () => {
    expect(paint("#ffffff", "noaa", 0)).toEqual([255, 255, 255, 0]);
    expect(paint("#fd0101", "noaa", 180)[3]).toBe(180);
  });

  it("knows IEM's old bright pictures from the others by their address", () => {
    expect(scaleOf("https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0R-200505122200/{z}/{x}/{y}.png")).toBe("classic");
    expect(scaleOf("https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::DMX-N0B-202612240049/{z}/{x}/{y}.png")).toBe("noaa");
    expect(scaleOf("https://opengeo.ncep.noaa.gov/geoserver/conus/ows?layers=conus_bref_qcd")).toBe("noaa");
  });
});
