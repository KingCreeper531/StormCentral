import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reverseGeocode } from "../api/place-names";
import { searchPlaces } from "../api/open-meteo-more";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const NORMAN = { id: "own-1", name: "Norman", region: "Oklahoma", country: "United States", countryCode: "US", lat: 35.22, lon: -97.44 };
const asked = vi.fn<(url: string) => Response | Promise<Response>>();
beforeEach(() => vi.stubGlobal("fetch", vi.fn(async (url: string) => asked(String(url)))));
afterEach(() => {
  vi.unstubAllGlobals();
  asked.mockReset();
});
const urls = () => asked.mock.calls.map(([u]) => u);

describe("searchPlaces", () => {
  it("asks our own list, telling it no more than the half degree looked at, and nobody else", async () => {
    asked.mockImplementation(() => json({ places: [NORMAN] }));
    expect(await searchPlaces("Norman", undefined, { lat: 35.2226, lon: -97.4395 })).toEqual([NORMAN]);
    expect(urls()).toEqual(["/api/places?q=Norman&near=35%2C-97.5"]);
  });
  it("asks Open-Meteo when ours fails or knows nothing", async () => {
    for (const own of [json({ error: "Too many requests — slow down." }, 503), json({ error: "x" }, 502), json({ places: [] })]) {
      asked.mockReset();
      asked.mockImplementation((u) => (u.startsWith("/api") ? own : json({ results: [{ id: 5, name: "London", latitude: 51.5, longitude: -0.1, country_code: "GB" }] })));
      expect((await searchPlaces("SW1A 1AA", undefined, { lat: 35.2226, lon: -97.4395 }))[0]!.name).toBe("London");
      expect(urls()[1]).toMatch(/^https:\/\/geocoding-api\.open-meteo\.com\//);
      expect(urls()[1]).not.toMatch(/35|97/);
    }
  });
  it("fails when ours didn't answer and Open-Meteo knows none: nobody has looked it up", async () => {
    asked.mockImplementation((u) => (u.startsWith("/api") ? json({ error: "Too many people." }, 503) : json({})));
    await expect(searchPlaces("Moore OK")).rejects.toThrow();
  });
  it("says there is no such place when ours knows none and Open-Meteo is down", async () => {
    asked.mockImplementation((u) => (u.startsWith("/api") ? json({ places: [] }) : json({}, 503)));
    expect(await searchPlaces("qqxxzz")).toEqual([]);
  });
});

describe("reverseGeocode", () => {
  const square = { towns: [["Norman", "OK", [[0, 0, 2048, 0, 0, 2048, -2048, 0]]]], counties: [], waters: [], near: [] };
  it("asks for the square only, once, and never for the position", async () => {
    asked.mockImplementation(() => json(square));
    expect(await reverseGeocode(35.2226, -97.4395)).toBe("Norman, OK");
    expect(await reverseGeocode(35.3111, -97.3222)).toBe("Norman, OK");
    expect(urls()).toEqual(["/api/places/names?square=180165"]);
  });
  it("tells nobody else the position when ours is only slow", async () => {
    asked.mockImplementation(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
    await expect(reverseGeocode(40.1, -90.9)).rejects.toThrow("timed out");
    expect(urls().every((u) => u.startsWith("/api/places/names?square="))).toBe(true);
  });
  it("asks BigDataCloud when ours can't be had, and ours again the next time", async () => {
    asked.mockImplementation((u) => (u.startsWith("/api") ? json({}, 503) : json({ city: "Moore", principalSubdivisionCode: "US-OK" })));
    expect(await reverseGeocode(36.12345, -95.98765)).toBe("Moore, OK");
    expect(urls()[1]).toContain("latitude=36.12&longitude=-95.99&");
    asked.mockImplementation(() => json(square));
    expect(await reverseGeocode(36.1, -95.9)).toBe("Norman, OK");
  });
});
