import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { PolygonalGeometry } from "./geo";
import { decodePack, encodePack, measure } from "./hazard-packs";

const alert = (id: string, geometry: PolygonalGeometry | null) => ({ id, event: "Wind Advisory", areaDesc: "Cañon City", description: "", geometry }) as unknown as WeatherAlert;
const polygon = (...coordinates: number[][][]) => ({ type: "Polygon", coordinates }) as PolygonalGeometry;
const there = (alerts: WeatherAlert[]) => decodePack(encodePack(alerts));

describe("the hazard map's packs", () => {
  it("bring every outline back number for number, holes, islands and all", () => {
    const alerts = [
      alert("hundredths", polygon([[-97.52, 35.47], [-97.5, 35.47], [-97.51, 35.6], [-97.52, 35.47]])),
      alert("thousandths, with a hole", polygon([[-100, 30], [-90, 30], [-95.123, 40.001], [-100, 30]], [[-96, 32], [-95.5, 32], [-95.5, 32.007], [-96, 32]])),
      alert("islands", { type: "MultiPolygon", coordinates: [[[[179.99, 51.2], [179.98, 51.3], [179.9, 51.1], [179.99, 51.2]]], [[[-179.99, -51.2], [-179.98, 0], [0, 0], [-179.99, -51.2]]]] } as PolygonalGeometry),
      alert("one island of many", { type: "MultiPolygon", coordinates: [[[[1, 1], [2, 1], [2, 2], [1, 1]]]] } as PolygonalGeometry),
      alert("left open", polygon([[1, 1], [2, 1], [2, 2]])),
      alert("nothing to draw", null),
    ];
    expect(there(alerts)).toEqual(alerts);
  });

  it("bring any corner on the grid back exactly", () => {
    // Every thousandth of a degree over a stretch, and the far ends of the world.
    const corners = Array.from({ length: 20_000 }, (_, i) => [Math.round((-180 + i * 0.0173) * 1000) / 1000, Math.round((-90 + i * 0.0089) * 1000) / 1000]);
    const a = [alert("all", polygon([...corners, corners[0]!]))];
    expect(there(a)).toEqual(a);
  });

  it("never round an outline that is finer than they count: it travels as it is", () => {
    const fine = alert("fine", polygon([[-97.51234, 35.4], [-97.5, 35.4], [-97.5, 35.5], [-97.51234, 35.4]]));
    const after = alert("after", polygon([[-97.5, 35.4], [-97.4, 35.4], [-97.4, 35.5], [-97.5, 35.4]]));
    expect(there([fine, after])).toEqual([fine, after]);
  });

  it("say so when one is cut off, rather than drawing half of it", () => {
    const bytes = encodePack([alert("x", polygon([[-97.52, 35.47], [-97.5, 35.47], [-97.51, 35.6], [-97.52, 35.47]]))]);
    expect(() => decodePack(bytes.subarray(0, bytes.length - 2))).toThrow();
  });

  it("know the box around an outline", () => {
    expect(measure(polygon([[-97, 35], [-96, 35], [-96, 36.5], [-97, 35]]))).toEqual({ box: [-97, 35, -96, 36.5], points: 4 });
    expect(measure(null).points).toBe(0);
  });
});
