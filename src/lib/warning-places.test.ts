import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { PlaceKind, StormPlace } from "./places/places";
import { areaToCount, COUNTED_KINDS, countPlaces, hardlyListed, listYears, shapeKey } from "./warning-places";

// With the lists there.
vi.mock("./places/places", async (real) => ({ ...(await real<object>()), SHOWN_KINDS: ["airport", "school", "care", "mobileHomes", "hospital"] }));

const box: WeatherAlert["geometry"] = { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 35]]] };
const alert = (event: string, more: Partial<WeatherAlert> = {}) => ({ event, geometry: box, ...more }) as WeatherAlert;
const place = (kind: PlaceKind, i: number): StormPlace => ({ id: `${kind}${i}`, kind, name: null, lat: 35, lon: -97 });

describe("which warnings are counted in", () => {
  it("official tornado, severe thunderstorm and flash flood warnings, emergencies too", () => {
    for (const e of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]) expect(areaToCount(alert(e, { source: "nws" })), e).toBe(box);
    expect(areaToCount(alert("Tornado Warning", { tags: ["TORNADO EMERGENCY"] }))).toBe(box);
  });
  it("nothing else", () => {
    for (const e of ["Tornado Watch", "Flood Warning", "Flood Advisory", "Special Weather Statement", "Winter Storm Warning", "Spotter Tornado Warning"]) expect(areaToCount(alert(e)), e).toBeNull();
    for (const source of ["spotter", "eccc", "dwd", "spc"] as const) expect(areaToCount(alert("Tornado Warning", { source })), source).toBeNull();
  });
  it("only with a drawn shape of its own", () => {
    expect(areaToCount(alert("Flash Flood Warning", { geometry: null }))).toBeNull();
    expect(areaToCount(alert("Flash Flood Warning", { area: true }))).toBeNull();
    expect(areaToCount(alert("Flash Flood Warning", { geometry: { type: "Polygon", coordinates: [] } }))).toBeNull();
  });
  it("knows the same shape in a new answer from the feed", () => {
    expect(shapeKey(structuredClone(box!))).toBe(shapeKey(box!));
    expect(shapeKey({ type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36.1], [-98, 35]]] })).not.toBe(shapeKey(box!));
  });
});

describe("what is counted", () => {
  it("counts each kind, hospitals first in the list", () => {
    expect(countPlaces([place("school", 1), place("school", 2), place("care", 1), place("hospital", 1)])).toEqual({ hospital: 1, school: 2, care: 1, mobileHomes: 0, airport: 0 });
    expect(COUNTED_KINDS[0]).toBe("hospital");
  });
  it("says the years of the lists it counted", () => {
    const years = { school: "2023", care: "2021", mobileHomes: "2020 to 2022", airport: "2025", hospital: "2024" };
    expect(listYears(years)).toEqual({ from: "2020", to: "2025" });
    expect(listYears({ ...years, care: "2023" }, ["school", "care"])).toEqual({ from: "2023", to: "2023" });
  });
});

it("knows where the lists have next to nothing: not on the mainland or in Alaska", () => {
  const at = (lon: number, lat: number) => hardlyListed({ type: "Polygon", coordinates: [[[lon, lat], [lon + 0.1, lat], [lon, lat + 0.1], [lon, lat]]] });
  expect(at(-66.1, 18.4)).toEqual(["care", "mobileHomes"]);
  expect(at(-157.8, 21.3)).toEqual(["mobileHomes"]);
  for (const [lon, lat] of [[-97.5, 35.3], [-149.9, 61.2], [-80.2, 25.8]] as const) expect(at(lon, lat)).toEqual([]);
});
