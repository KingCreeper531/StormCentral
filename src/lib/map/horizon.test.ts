import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { hazeOf, maxPitchAt, horizonSky } from "./horizon";
import { HORIZON_PITCH, MAX_PITCH } from "./style";

describe("the horizon", () => {
  it("is only reached close in, without a jump on the way", () => {
    expect([4, 11, 12, 13, 18].map(maxPitchAt)).toEqual([MAX_PITCH, MAX_PITCH, (MAX_PITCH + HORIZON_PITCH) / 2, HORIZON_PITCH, HORIZON_PITCH]);
    // At 60 and below MapLibre loads far tiles as fine as near ones.
    expect(MAX_PITCH).toBeGreaterThan(60);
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
