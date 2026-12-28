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

it("a list of zones isn't in a state that only an islet of it falls in by our rough borders", () => {
  const areas = (...some: [south: number, north: number, west: number, east: number][]): Pick<WeatherAlert, "geometry"> => ({
    geometry: { type: "MultiPolygon", coordinates: some.map(([s, n, w, e]) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]]) },
  });
  // As the weather service had them on 28 December 2026: an islet of Accomack, Virginia, half a km² beside Maryland, and Fishers Island, New York, 9 km² beside Connecticut.
  const [accomack, islet] = [[37.5, 37.85, -75.85, -75.55], [37.9, 37.91, -75.91, -75.9]] as const;
  const [longIsland, fishers] = [[40.7, 41, -73.4, -72.5], [41.26, 41.28, -72.02, -71.97]] as const;
  expect(statesOf(areas([...islet]), "zones")).toEqual(["MD"]);
  expect(statesOf(areas([...accomack], [...islet]), "zones")).toEqual(["VA"]);
  expect(statesOf(areas([...fishers]), "zones")).toEqual(["CT"]);
  expect(statesOf(areas([...longIsland], [...fishers]), "zones")).toEqual(["NY"]);
  // Better one state too many than one missing. A zone that is as small as they come, Block Island, 24 km², beside all of Connecticut and Massachusetts' coast:
  expect(statesOf(areas([41.4, 42, -73.4, -72], [41.15, 41.21, -71.61, -71.565]), "zones")).toEqual(["CT", "RI"]);
  // Washington beside Maryland.
  expect(statesOf(areas([38.95, 39.6, -77.4, -76.4], [38.86, 38.94, -77.05, -76.96]), "zones").sort()).toEqual(["DC", "MD"]);
  // Two small ones of about the same size, neither with nearly all.
  expect(statesOf(areas([37.7, 37.72, -75.7, -75.68], [...islet]), "zones").sort()).toEqual(["MD", "VA"]);
  // An outline drawn by hand is as it is.
  expect(statesOf(areas([...accomack], [...islet]), "drawn")).toEqual(["VA", "MD"]);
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
