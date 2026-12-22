import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { mercatorY } from "./geo";
import { asExpression, withoutTown } from "./map-place-label";

const NORMAN = { lat: 35.2226, lon: -97.4395 };
const Z = 6;
const EXTENT = 8192;

/** Evaluates a filter the way MapLibre does for a point in a tile. */
function passes(filter: unknown, properties: Record<string, unknown>, p = NORMAN) {
  const x = ((p.lon + 180) / 360) * 2 ** Z;
  const y = (0.5 - mercatorY(p.lat) / (2 * Math.PI)) * 2 ** Z;
  const canonical = { z: Z, x: Math.floor(x), y: Math.floor(y) };
  const pt = { x: Math.round((x % 1) * EXTENT), y: Math.round((y % 1) * EXTENT) };
  return featureFilter(filter as never, "filter").filter({ zoom: Z } as never, { type: 1, properties, geometry: [[pt]] } as never, canonical as never);
}

describe("asExpression", () => {
  // CARTO's and MapTiler's own filters look like these.
  const legacy: unknown[] = [
    ["all", ["==", "class", "city"], ["<=", "rank", 6]],
    ["any", ["in", "kind_detail", "city", "town"], ["!has", "name"]],
    ["none", ["==", "class", "city"], ["!in", "rank", 1, 2]],
    ["all", ["!=", "class", "city"], [">", "rank", 6], ["has", "name"]],
    ["==", ["get", "class"], "city"],
    ["match", ["get", "class"], ["city", "town"], true, false],
    undefined,
  ];
  const features = [{ class: "city", rank: 3, name: "Norman" }, { class: "town", rank: 9, name: "Goldsby" }, { kind_detail: "town", rank: 2 }, { class: "city", rank: 7, name: "X" }];
  it("keeps exactly the features the basemap's own filter keeps", () => {
    for (const f of legacy) for (const p of features) expect([f, p, passes(asExpression(f), p)]).toEqual([f, p, f ? passes(f, p) : true]);
  });
});

describe("withoutTown", () => {
  const filter = withoutTown(["all", ["==", "class", "city"], ["<=", "rank", 6]], "Norman", NORMAN);
  it("leaves out the place's own name near the marker, in either tile schema", () => {
    expect(passes(filter, { class: "city", rank: 3, name: "Norman" })).toBe(false);
    expect(passes(filter, { class: "city", rank: 3, name: "Norman", "name:en": "Norman" }, { lat: 35.25, lon: -97.5 })).toBe(false);
    expect(passes(filter, { class: "city", rank: 3, name: "Нормен", name_en: "Norman" })).toBe(false);
  });
  it("keeps other towns, and a town of that name elsewhere", () => {
    expect(passes(filter, { class: "city", rank: 3, name: "Moore" })).toBe(true);
    expect(passes(filter, { class: "city", rank: 3, name: "Norman" }, { lat: 34.45, lon: -93.68 })).toBe(true);
    expect(passes(filter, { class: "town", rank: 3, name: "Moore" })).toBe(false);
  });
  it("leaves the layer alone without a name", () => {
    expect(withoutTown(undefined, "", NORMAN)).toBeNull();
  });
});
