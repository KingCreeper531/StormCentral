import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { beforeAll, expect, it } from "vitest";
import { knownIn48 } from "@/lib/us-outline";
import { touchesWarned } from "./world-warnings-layer";
import { SLOTS } from "@/lib/map/dress";
import { onDark, WORLD_SLOT, worldFeatures, worldLayers } from "./world-warnings-style";
import type { WorldWarning } from "@/lib/world/types";

/** What a computer's map shows around a place at zoom 7. */
const around = (lat: number, lon: number) => ({ west: lon - 4, east: lon + 4, south: lat - 2.5, north: lat + 2.5 });

beforeAll(async () => void (await knownIn48(31.76, -106.49)));

it("asks for the warnings wherever a country is in view that has them", () => {
  const there = { juarez: [31.69, -106.42], tijuana: [32.51, -117.04], monterrey: [25.67, -100.31], chihuahua: [28.63, -106.08], hermosillo: [29.07, -110.96], berlin: [52.52, 13.4], quito: [-0.18, -78.47], wellington: [-41.29, 174.78], reykjavik: [64.15, -21.94], tokyo: [35.68, 139.7] } as const;
  for (const [name, [lat, lon]] of Object.entries(there)) expect([name, touchesWarned(around(lat, lon))]).toEqual([name, true]);
});
it("and for nothing where only the US, Canada, or a country without them is", () => {
  const ours = { norman: [35.2, -97.4], denver: [39.74, -104.99], detroit: [42.33, -83.05], seattle: [47.6, -122.33], toronto: [43.65, -79.38], winnipeg: [49.9, -97.1], anchorage: [61.2, -149.9], honolulu: [21.3, -157.86], boston: [42.36, -71.06], miami: [25.76, -80.19] } as const;
  for (const [name, [lat, lon]] of Object.entries(ours)) expect([name, touchesWarned(around(lat, lon))]).toEqual([name, false]);
});
it("a warning a few hundred meters across is a dot until it's large enough to see, and a large one never", () => {
  const square = (size: number) => ({ type: "Polygon" as const, coordinates: [[[10, 50], [10 + size, 50], [10 + size, 50 + size], [10, 50 + size], [10, 50]]] });
  const w = { id: "de:1", begins: null, level: null, area: { by: "drawn" } } as unknown as WorldWarning;
  const dots = (size: number) => worldFeatures([w], new Map([["de:1", square(size)]]), 0).features.filter((f) => f.geometry.type === "Point");
  // Some 700 m from north to south: six pixels at zoom 8.7.
  expect(dots(0.0065)[0]!.properties).toMatchObject({ id: "de:1", until: expect.closeTo(8.7, 0) });
  expect(dots(8)).toEqual([]);
});

it("the gravest colors are never the ones a dark map swallows", () => {
  const box = { type: "Polygon" as const, coordinates: [[[10, 50], [18, 50], [18, 55], [10, 55], [10, 50]]] };
  const look = (color: string, dark: boolean) => worldFeatures([{ id: "a", begins: null, level: { color, word: "", step: 1 }, area: { by: "regions" } } as unknown as WorldWarning], new Map([["a", box]]), 0, dark).features[0]!.properties!;
  // Japan's emergency and danger warnings, Germany's violet: its own color inside, a light edge around it.
  for (const c of ["#0c000c", "#aa00aa", "#880e4f"]) expect(look(c, true)).toMatchObject({ color: c, edge: "#ffffff", wash: "#ffffff", lost: 1 });
  for (const c of ["#f2e700", "#ff2800", "#e53935", "#fb8c00"]) expect(look(c, true)).toMatchObject({ lost: 0, wash: c });
  expect(look("#0c000c", false)).toMatchObject({ lost: 0, wash: "#0c000c" });
});

it("lies under the US's and Canada's warnings, and over the radar", () => {
  const at = (slot: string) => Object.values(SLOTS).indexOf(slot as never);
  expect(at(WORLD_SLOT)).toBeLessThan(at(SLOTS.warnings));
  expect(at(WORLD_SLOT)).toBeGreaterThan(at(SLOTS.radar));
});

it("goes by the ground that is there: pictures from space, a land color of one's own, then the map's", () => {
  const map = { satellite: false, land: null, dark: false };
  expect([map, { ...map, dark: true }, { ...map, satellite: true }, { ...map, land: "#14204a" }, { ...map, dark: true, land: "#f0ead6" }, { ...map, satellite: true, land: "#f0ead6" }].map(onDark)).toEqual([false, true, true, true, false, true]);
});

it("of two on the same ground the graver one lies on top, also where the country gives no level", () => {
  const box = { type: "Polygon" as const, coordinates: [[[-81, -5], [-75, -5], [-75, 1], [-81, 1], [-81, -5]]] };
  const top = (...of: [severity: string, step?: number][]) => {
    const all = of.map(([severity, step], i) => ({ id: `${i}`, begins: null, severity, level: step === undefined ? null : { color: "#fb8c00", word: "", step }, area: { by: "drawn" } }) as unknown as WorldWarning);
    const { features } = worldFeatures(all, new Map(all.map((w) => [w.id, box])), 0);
    return of[Number(features.sort((a, b) => a.properties!.order - b.properties!.order).at(-1)!.properties!.id)];
  };
  // Ecuador's on December 29, 2026, in its list's order: the last one was on top.
  expect(top(["Extreme"], ["Severe"], ["Moderate"])).toEqual(["Extreme"]);
  // And Mexico's.
  expect(top(["Severe"], ["Moderate"])).toEqual(["Severe"]);
  // A level counts before the word for the severity, whatever that is.
  expect(top(["Unknown", 3], ["Extreme", 2])).toEqual(["Unknown", 3]);
  expect(top(["Severe", 2], ["Moderate", 2])).toEqual(["Severe", 2]);
});

it("the line of one that leads lets no other color through, also before it begins; any other's is paler then, and every wash", () => {
  const of = (layer: string, property: string, later: number, strong: number) => {
    const paint = worldLayers().find((l) => l.id === layer)!.paint as Record<string, unknown>;
    const made = createExpression(paint[property], `${layer}.paint.${property}`);
    if (made.result === "error") throw new Error(JSON.stringify(made.value));
    return made.value.evaluate({ zoom: 7 }, { type: 3, properties: { later, strong, lost: 0, by: "regions" } } as never) as number;
  };
  for (const [layer, property] of [["world-line", "line-opacity"], ["world-dot", "circle-opacity"]] as const) expect([[1, 1], [0, 1], [0, 0], [1, 0]].map(([later, strong]) => of(layer, property, later!, strong!))).toEqual([1, 1, 1, 0.6]);
  expect(of("world-fill", "fill-opacity", 1, 1)).toBeLessThan(of("world-fill", "fill-opacity", 0, 1));
});
