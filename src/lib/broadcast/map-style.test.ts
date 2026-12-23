import { expect, it } from "vitest";
import { DEFAULT_MAP_STYLE } from "../map/style";
import { airMapStyle } from "./map-style";

it("quiets the basemap on air but leaves what someone chose themselves", () => {
  const plain = airMapStyle(DEFAULT_MAP_STYLE, true);
  expect(plain).toMatchObject({ placeLabels: false, poiLabels: false, roads: "major", roadColor: "#5b6779", counties: { show: "always", color: "#3d4756" } });
  expect(airMapStyle(DEFAULT_MAP_STYLE, false).roadColor).toBe("#b7bec9");
  const own = { ...DEFAULT_MAP_STYLE, roads: "off" as const, roadColor: "#112233", water: "#445566", counties: { show: "off" as const, color: "#abcdef", width: 2 } };
  expect(airMapStyle(own, true)).toMatchObject({ roads: "off", roadColor: "#112233", water: "#445566", counties: own.counties });
});
