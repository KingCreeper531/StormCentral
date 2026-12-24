import { expect, it } from "vitest";
import { LAND_COLORS, LINE_COLORS, ROAD_COLORS, WATER_COLORS } from "@/components/map/map-style-controls";
import { colorName } from "./color-names";
import { DRAW_COLORS } from "./draw/shapes";
import { translator } from "./i18n/core";

it.each([DRAW_COLORS, LINE_COLORS, ROAD_COLORS, WATER_COLORS, LAND_COLORS])("every color to pick has a name of its own beside the others (%#)", (...group) => {
  const names = group.map((c) => colorName(c as string));
  expect(names.join()).not.toContain("#");
  expect(new Set(names).size).toBe(group.length);
  expect(names.map((n) => translator("en")(n))).toEqual(names);
});
