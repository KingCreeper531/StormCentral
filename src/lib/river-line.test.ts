import { describe, expect, it } from "vitest";
import { loadRivers, namesRiver } from "./flood-part";
import type { PolygonalGeometry } from "./geo";
import { inside, isStub, sameRiver } from "./river-line";

describe("the river a flood warning is about, on the map", () => {
  it("is known by its whole name, however it's written", () => {
    for (const [told, drawn] of [["Passaic River", "Passaic River"], ["St Johns River", "Saint Johns River"], ["St. Mary's River", "Saint Marys River"], ["South Branch of the Rancocas Creek", "South Branch Rancocas Creek"], ["Rio Grande River", "Río Grande River"], ["N Fork Flathead River", "North Fork Flathead River"]] as const) expect(sameRiver(told)([undefined, drawn]), told).toBe(true);
  });
  it("is never the nearest one, or one that only sounds like it", () => {
    for (const drawn of ["Little Red River", "Red River South", "Red", "Red Creek", ""]) expect(sameRiver("Red River")([drawn, undefined]), drawn).toBe(false);
  });
  it("isn't lit where only a stub in the area has its name", () => {
    const area: PolygonalGeometry = { type: "Polygon", coordinates: [[[-96.5, 35.5], [-96, 35.5], [-96, 35.8], [-96.5, 35.8], [-96.5, 35.5]]] };
    expect(isStub([[[-96.02, 35.7], [-96.01, 35.71]]], area)).toEqual({ stub: true, whole: true });
    // In pieces, as the map's tiles have it: together they go right through.
    expect(isStub([[[-96.5, 35.6], [-96.4, 35.61]], [[-96.1, 35.7], [-96.0, 35.7]]], area).stub).toBe(false);
    expect(isStub([], area).stub).toBe(false);
    // Only a part of the area on the screen: by that part, and not for good.
    expect(isStub([[[-96.02, 35.7], [-96.01, 35.71]]], area, [-96.4, 35.4, -95.9, 35.9])).toEqual({ stub: true, whole: false });
    expect(isStub([[[-96.33, 35.6], [-96.28, 35.61]]], area, [-96.32, 35.58, -96.27, 35.62])).toEqual({ stub: false, whole: false });
    // Right on top of the stub: both its ends are in view, so it's known how short it is.
    expect(isStub([[[-96.02, 35.7], [-96.01, 35.71]]], area, [-96.025, 35.695, -96.005, 35.715])).toEqual({ stub: true, whole: false });
  });
  it("is cut where the warned area ends, also where it leaves and comes back", () => {
    const square: PolygonalGeometry = { type: "Polygon", coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
    expect(inside([[-5, 5], [5, 5], [15, 5]], square)).toEqual([[[0, 5], [5, 5], [10, 5]]]);
    // One long stretch right across, without a point of its own inside.
    expect(inside([[-5, 2], [15, 2]], square)).toEqual([[[0, 2], [10, 2]]]);
    expect(inside([[5, 5], [15, 5], [15, 8], [5, 8]], square)).toEqual([[[5, 5], [10, 5]], [[10, 8], [5, 8]]]);
    expect(inside([[11, 0], [12, 9]], square)).toEqual([]);
    expect(inside([[1, 1], [2, 2]], square)).toEqual([[[1, 1], [2, 2]]]);
    // Two areas, and a hole in one.
    const two: PolygonalGeometry = { type: "MultiPolygon", coordinates: [[square.coordinates[0]!, [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]], [[[20, 0], [30, 0], [30, 10], [20, 10], [20, 0]]]] };
    expect(inside([[2, 5], [25, 5]], two).map((l) => l.map(([x]) => x))).toEqual([[2, 4], [6, 10], [20, 25]]);
  });
});

it("only a warning that names one river opens closer, once its words can be read", async () => {
  const a = (where: string, event = "Flood Warning") => ({ event, sent: "2026-12-25T10:10:00Z", description: `* WHAT...Major flooding is forecast.\n\n* WHERE...${where}.\n\n* WHEN...Until further notice.` });
  expect(namesRiver(a("Passaic River at Pine Brook"))).toBe(false);
  await loadRivers();
  expect(namesRiver(a("Passaic River at Pine Brook"))).toBe(true);
  expect(namesRiver(a("Portions of northeast New Jersey, including Essex County"))).toBe(false);
  expect(namesRiver(a("Passaic River at Pine Brook", "Flash Flood Warning"))).toBe(false);
  expect(namesRiver({ event: "Flood Warning" })).toBe(false);
});
