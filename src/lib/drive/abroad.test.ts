import { describe, expect, it } from "vitest";
import { abroadAt, abroadOn, isAbroad } from "./abroad";

describe("where a drive leaves the country", () => {
  it("knows the neighbours' towns from ours, also right across a river", () => {
    for (const [lat, lon, c] of [[47.36, -68.32, null], [47.38, -68.24, "Canada"], [49.2, -95.3, "Canada"], [31.69, -106.42, "Mexico"], [31.76, -106.49, null], [42.33, -83.05, null], [42.28, -83.0, "Canada"], [32.5, -117.02, "Mexico"], [32.72, -117.16, null]] as const) expect([lat, lon, abroadAt(lat, lon)]).toEqual([lat, lon, c]);
  });
  it("takes no bridge of ours over wide water for a neighbour's", () => {
    // Mackinac Bridge, South Padre Island, the Chesapeake Bay, the Seven Mile Bridge.
    for (const [lat, lon] of [[45.817, -84.728], [26.083, -97.187], [37.03, -76.08], [24.69, -81.17]] as const) expect(abroadAt(lat, lon)).toBeNull();
  });
  it("looks between a line's points", () => {
    // Warroad to the Northwest Angle, and one through Montana.
    expect(abroadOn([[48.9, -95.31], [49.37, -95.15]])).toEqual(["Canada"]);
    expect(abroadOn([[48.5, -109.7], [48.4, -106.5]])).toEqual([]);
  });
  it("leaves us our road to a crossing, and not the one behind it", () => {
    expect(isAbroad([[31.9, -108.35], [31.34, -108.53], [31.32, -108.53]])).toBe(false);
    expect(isAbroad([[47.38, -68.24], [47.4, -68.2]])).toBe(true);
  });
});
