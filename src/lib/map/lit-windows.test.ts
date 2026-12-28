import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { NOAA_COLORS } from "../radar/picture-colors";
import { buildings3dLayer } from "./buildings-3d";
import { LIT_ROOFS, LIT_WALLS, litLayers, windowPictures } from "./lit-windows";
import type { BaseLayer } from "./style";

const base = [{ id: "building", type: "fill", source: "houses", "source-layer": "buildings" }] as BaseLayer[];

describe("lit windows", () => {
  it("make two valid layers whose pictures are there", () => {
    const layers = litLayers(buildings3dLayer(base, { dark: true, satellite: false, terrain: false, weather: false, level: "full" }) as never);
    expect(layers.map((l) => l.id)).toEqual([LIT_WALLS, LIT_ROOFS]);
    expect(validateStyleMin({ version: 8, sources: { houses: { type: "vector", url: "https://example.com" } }, layers } as never).map((e) => e.message)).toEqual([]);
    const named = JSON.stringify(layers).match(/lit-\d-[\d.]+/g)!;
    expect(new Set(named)).toEqual(new Set(windowPictures().map((p) => p.id)));
  });
  it("are the same every time, and light only some", () => {
    const [a, b] = [windowPictures(), windowPictures()];
    expect(a[0]!.data).toEqual(b[0]!.data);
    for (const { data } of a) {
      const bright = data.filter((v, i) => i % 4 === 0 && v > 100).length / (data.length / 4);
      expect(bright).toBeGreaterThan(0.02);
      expect(bright).toBeLessThan(0.2);
    }
  });
  it("have a light that is no rain's color", () => {
    const [r, g, b] = [232, 216, 182];
    // From 5 dBZ on: under that the pictures are clear.
    for (const c of NOAA_COLORS.slice(7)) expect(Math.hypot(...[0, 2, 4].map((i, k) => parseInt(c.slice(i, i + 2), 16) - [r, g, b][k]!)), c).toBeGreaterThan(75);
  });
});
