import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { hazeOf, HORIZON_PITCH, maxPitchAt, horizonSky } from "./horizon";

describe("the horizon", () => {
  it("is only reached close in, without a jump on the way", () => {
    expect([4, 11, 12, 13, 18].map(maxPitchAt)).toEqual([60, 60, 65, HORIZON_PITCH, HORIZON_PITCH]);
  });
  it("has haze over the ground only where that's asked for", () => {
    for (const look of [{ dark: true, satellite: false }, { dark: false, satellite: false }, { dark: true, satellite: true }]) {
      for (const haze of [true, false]) expect(validateStyleMin({ version: 8, sources: {}, layers: [], sky: horizonSky(look, haze) } as never)).toEqual([]);
      // At 1 MapLibre draws none.
      expect(horizonSky(look, false)["fog-ground-blend"]).toBe(1);
      expect(horizonSky(look, true)["fog-ground-blend"]).toBeLessThan(1);
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hazeOf(look).slice(i, i + 2), 16)) as [number, number, number];
      expect(b - Math.min(r, g)).toBeLessThan(16);
    }
  });
});
