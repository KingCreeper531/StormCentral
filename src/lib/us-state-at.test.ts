import { expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import { US_STATES } from "./us-states";
import { partsOf, statesOf } from "./us-state-at";
import { STATE_OUTLINES } from "./us-states-data";

/** A box of so many degrees around each place. */
const at = (half: number, ...places: [lat: number, lon: number][]): Pick<WeatherAlert, "geometry"> => ({
  geometry: { type: "MultiPolygon", coordinates: places.map(([lat, lon]) => [[[lon - half, lat - half], [lon + half, lat - half], [lon + half, lat + half], [lon - half, lat + half], [lon - half, lat - half]]]) },
});

it("has an outline for every state, Washington and the territories", () => expect(Object.keys(STATE_OUTLINES).sort()).toEqual(Object.keys(US_STATES).sort()));

it.each([
  ["Denver", 39.74, -104.99, "CO"], ["Washington", 38.9, -77.02, "DC"], ["Boston", 42.33, -71.1, "MA"], ["Key West", 24.56, -81.78, "FL"], ["Honolulu", 21.32, -157.85, "HI"], ["Anchorage", 61.2, -149.8, "AK"],
  ["Attu, past 180°", 52.9, 172.9, "AK"], ["San Juan", 18.4, -66.06, "PR"], ["Guam", 13.45, 144.78, "GU"], ["Pago Pago", -14.3, -170.7, "AS"], ["Saint Croix", 17.73, -64.75, "VI"],
])("a zone at %s is in its state", (_, lat, lon, code) => expect(statesOf(at(0.02, [lat, lon]), "zones")).toEqual([code]));

it("a zone or a county lies in one state, whichever has most of it; a hand-drawn flood can cross the border", () => {
  // Around the corner of Kansas and Missouri at 94.6° W.
  const both = at(0.2, [38.5, -94.65]);
  expect(statesOf(both, "zones")).toEqual(["KS"]);
  expect(statesOf(both, "drawn").sort()).toEqual(["KS", "MO"]);
  // A sliver over the line is our outline's roughness, not a second state.
  expect(statesOf(at(0.2, [38.5, -94.79]), "drawn")).toEqual(["KS"]);
});

it("water is off the states whose shores it touches, or off the nearest one", () => {
  expect(statesOf(at(0.25, [38.95, -75.1]), "sea").sort()).toEqual(["DE", "NJ"]);
  expect(statesOf(at(0.3, [39.2, -73.2]), "sea")).toEqual(["NJ"]);
  expect(statesOf(at(0.5, [57, -152]), "sea")).toEqual(["AK"]);
});

it("the islands that are no state's or territory's have none, and neither has an alert without an outline", () => {
  // Pohnpei, Majuro and Palau: Guam's office warns for them.
  for (const place of [[6.9, 158.2], [7.1, 171.3], [7.5, 134.6]] as [number, number][]) expect(statesOf(at(0.1, place), "zones")).toEqual([]);
  expect(statesOf({ geometry: null }, "zones")).toEqual([]);
});

it("says the part of a state, and none for one it goes all through", () => {
  const part = (a: Pick<WeatherAlert, "geometry">) => partsOf(a, "zones").map((p) => `${p.code} ${p.part}`);
  expect(part(at(0.2, [41.4, -120.2]))).toEqual(["CA n"]);
  expect(part(at(0.2, [32.9, -116.5]))).toEqual(["CA se"]);
  expect(part(at(0.2, [38.5, -98.4]))).toEqual(["KS middle"]);
  expect(part(at(0.2, [37.3, -101.5], [39.7, -95.2]))).toEqual(["KS null"]);
  expect(part(at(1.4, [38.5, -98], [38.5, -100.6]))).toEqual(["KS all"]);
  // The Aleutians on both sides of 180° are one end of Alaska.
  expect(part(at(0.1, [52.9, 172.9], [51.9, -176.6]))).toEqual(["AK sw"]);
});
