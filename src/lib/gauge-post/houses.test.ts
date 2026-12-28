import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { GUESSED_M, isKnown, KNOWN_HEIGHT } from "./houses";

const drawn = (properties: Record<string, unknown>) => (createExpression(KNOWN_HEIGHT as never, "layers[0].paint.fill-extrusion-height").value as { evaluate: (g: unknown, f: unknown) => unknown }).evaluate({ zoom: 18 }, { type: "Polygon", properties, geometry: [] });

describe("the houses around a gauge's post", () => {
  it("are as high as Overture knows, and one whose height our build guessed is drawn like one nobody knows", () => {
    expect([{ h: 9 }, { h: 7.5, g: 1 }, {}].map(drawn)).toEqual([9, GUESSED_M, GUESSED_M]);
  });
  it("stand up only for a height somebody knows", () => {
    expect([{ h: 9 }, { h: 7.5, g: 1 }, {}].map(isKnown)).toEqual([true, false, false]);
  });
});
