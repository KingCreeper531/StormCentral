import { readFileSync } from "node:fs";
import type { Map as MlMap } from "maplibre-gl";
import { expect, it } from "vitest";
import { tapsInLowView, TIMES } from "./low-view";

it("finds what's under a tap when the map's corner is in the sky, and changes nothing otherwise", () => {
  const asked: unknown[] = [];
  class Tile {
    queryRenderedFeatures(...a: unknown[]) {
      asked.push(a[TIMES]);
    }
  }
  class Tiles {
    tilesIn(_: unknown, times: number) {
      asked.push(times);
      return [{ tile: new Tile() }];
    }
  }
  const map = { style: { tileManagers: { a: new Tiles(), b: new Tiles() } } };
  tapsInLowView(map as unknown as MlMap);
  tapsInLowView(map as unknown as MlMap);
  for (const times of [1.8, -3, NaN]) for (const { tile } of map.style.tileManagers.b.tilesIn(null, times)) tile.queryRenderedFeatures(...Array.from({ length: TIMES }), times);
  expect(asked).toEqual([1.8, 1.8, 16, 16, 16, 16]);
  // A map without tiles yet, or of another build, stays as it is.
  tapsInLowView({ style: {} } as unknown as MlMap);
});

it("goes by the parts MapLibre has", () => {
  const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
  const values = /\n\tqueryRenderedFeatures\((layers, serializedLayers[^)]*)\)/.exec(code)![1]!.split(", ");
  expect(values[TIMES]).toBe("maxPitchScaleFactor");
  expect(code).toMatch(/\n\ttilesIn\(pointQueryGeometry, maxPitchScaleFactor,/);
  expect(code).toContain("this.tileManagers");
});
