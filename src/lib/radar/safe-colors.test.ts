import { describe, expect, it } from "vitest";
import { HAZARD_COLORS } from "../alerts";
import { BUILTIN_PALETTES } from "../pro/palettes";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { FAMILIES } from "./products";
import measured from "../pro/noaa-colors.json";
import { scaleOf } from "./picture-colors";
import { recolor } from "./recolor";
import { legendOf, safeColor } from "./safe-colors";

type Rgb = readonly number[];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** What someone without red (protan) or green (deutan) cones sees, in linear light: Machado, Oliveira and Fernandes 2009, severity 1. */
const EYES: Record<"usual" | "protan" | "deutan", number[][]> = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
type Eyes = keyof typeof EYES;

function lab(color: Rgb, eyes: Eyes): [number, number, number] {
  const c = color.map(linear);
  const [r, g, b] = EYES[eyes].map((row) => Math.min(1, Math.max(0, row.reduce((sum, m, i) => sum + m * c[i]!, 0)))) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** How different two colours look (CIE76). */
const apart = (a: Rgb, b: Rgb, eyes: Eyes) => Math.hypot(...lab(a, eyes).map((v, i) => v - lab(b, eyes)[i]!));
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
