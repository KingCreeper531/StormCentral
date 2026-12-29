import { beforeEach, expect, it, vi } from "vitest";
import { forgetPlaces, recentPlaces, rememberPlaces } from "./recent-places";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  return () => vi.unstubAllGlobals();
});
const at = (name: string, lat: number, source = "search") => ({ name, lat, lon: -80, country: "US", source });
const names = () => recentPlaces().map((p) => p.name);

it("keeps the place somebody had, and the one they went to, newest first and each once", () => {
  rememberPlaces(at("Boston, MA", 42), at("Peoria, IL", 40));
  expect(names()).toEqual(["Peoria, IL", "Boston, MA"]);
  rememberPlaces(at("Peoria, IL", 40), at("Boston, MA", 42.001));
  expect(names()).toEqual(["Boston, MA", "Peoria, IL"]);
});

it("leaves out the example, a link's place and where the phone is", () => {
  for (const source of ["default", "link", "gps"]) rememberPlaces(at("Norman, OK", 35, source));
  expect(names()).toEqual([]);
});

it("keeps four, with nothing but the place in them", () => {
  for (let i = 0; i < 6; i++) rememberPlaces(at("X", 0, "gps"), at(`T${i}`, 20 + i));
  expect(names()).toEqual(["T5", "T4", "T3", "T2"]);
  expect(Object.keys(recentPlaces()[0]!)).toEqual(["name", "lat", "lon", "country"]);
});

it("is empty with something else in the storage, or none", () => {
  for (const broken of ["{", "3", '[null,{"name":"A"},{"name":"","lat":1,"lon":1}]']) {
    kept.set("stormcentral:recent-places", broken);
    expect(names()).toEqual([]);
  }
  vi.stubGlobal("localStorage", undefined);
  expect(names()).toEqual([]);
  rememberPlaces(at("Boston, MA", 42));
});

it("lets go of one, or of all, and of nothing else that's kept", () => {
  kept.set("stormcentral:my-place", "mine");
  for (const [name, lat] of [["Boston, MA", 42], ["Peoria, IL", 40], ["Tulsa, OK", 36]] as const) rememberPlaces(at("X", 0, "gps"), at(name, lat));
  expect(forgetPlaces(at("Peoria", 40.001)).map((p) => p.name)).toEqual(["Tulsa, OK", "Boston, MA"]);
  expect(names()).toEqual(["Tulsa, OK", "Boston, MA"]);
  expect(forgetPlaces()).toEqual([]);
  expect(names()).toEqual([]);
  expect(kept.get("stormcentral:my-place")).toBe("mine");
});
