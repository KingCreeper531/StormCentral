import type { Feature, FeatureCollection, Polygon } from "geojson";
import { expect, it } from "vitest";
import { sameFeatures } from "./same-features";

const area = (): Polygon => ({ type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] });
const list = (...features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const of = (geometry: Polygon, properties: Record<string, unknown>): Feature => ({ type: "Feature", geometry, properties });

it("tells whether the map has these warnings already", () => {
  const [g, h] = [area(), area()];
  const now = list(of(g, { id: "a", color: "#f00" }), of(h, { id: "b", color: "#0f0" }));
  // Put together again a minute later, with nothing new.
  expect(sameFeatures(now, list(of(g, { id: "a", color: "#f00" }), of(h, { id: "b", color: "#0f0" })))).toBe(true);
  expect(sameFeatures(list(), list())).toBe(true);
  // One ended, one came, one got worse, one covers another area now, or another one lies on top.
  expect(sameFeatures(now, list(of(g, { id: "a", color: "#f00" })))).toBe(false);
  expect(sameFeatures(list(), now)).toBe(false);
  expect(sameFeatures(now, list(of(g, { id: "a", color: "#f0f" }), of(h, { id: "b", color: "#0f0" })))).toBe(false);
  expect(sameFeatures(now, list(of(area(), { id: "a", color: "#f00" }), of(h, { id: "b", color: "#0f0" })))).toBe(false);
  expect(sameFeatures(now, list(of(h, { id: "b", color: "#0f0" }), of(g, { id: "a", color: "#f00" })))).toBe(false);
  expect(sameFeatures(now, list(of(g, { id: "a", color: "#f00", emergency: 1 }), of(h, { id: "b", color: "#0f0" })))).toBe(false);
});
