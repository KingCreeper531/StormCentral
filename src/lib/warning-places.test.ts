import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { PlaceKind, StormPlace } from "./places/places";
import { areaToCount, COUNTED_KINDS, countLine, countPlaces, shapeKey } from "./warning-places";

// With the lists there.
vi.mock("./places/places", async (real) => ({ ...(await real<object>()), SHOWN_KINDS: ["airport", "school", "care", "mobileHomes", "hospital", "emergencyHospital"] }));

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
    expect(countPlaces([place("school", 1), place("school", 2), place("care", 1), place("hospital", 1)])).toEqual({ hospital: 1, emergencyHospital: 0, school: 2, care: 1, mobileHomes: 0, airport: 0 });
    expect(COUNTED_KINDS[0]).toBe("hospital");
  });
});

it("never says there are none where a list has a gap", () => {
  const all = ["assistedLiving", "mobileHomes", "privateSchools"] as const;
  expect(countLine("care", 0, [])).toEqual({ label: "Nursing and assisted living homes", value: "none mapped" });
  expect(countLine("care", 0, ["assistedLiving"]).value).toBe("not all on our lists");
  expect(countLine("care", 12, ["assistedLiving"]).value).toBe("{n} mapped, not all");
  expect(countLine("mobileHomes", 0, all).value).toBe("not on our lists");
  expect(countLine("mobileHomes", 0, ["assistedLiving"]).value).toBe("none mapped");
  expect(countLine("school", 47, all)).toEqual({ label: "Public schools", value: "{n} mapped" });
  expect(countLine("school", 47, []).label).toBe("Schools");
});
