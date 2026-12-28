import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Check } from "./health";
import { inside, lifeboatCheck, twice, warnedPlace } from "./lifeboat-check";

const NOW = Date.parse("2026-12-25T13:00:00Z");
const time = (min: number) => new Date(NOW + min * 60_000).toISOString();
const square = (lon: number, lat: number) => ({ type: "Polygon", coordinates: [[[lon, lat], [lon + 1, lat], [lon + 1, lat + 1], [lon, lat + 1], [lon, lat]]] });
const alert = (event: string, o: { geometry?: object | null; ends?: number; description?: string; zone?: string } = {}) => ({
  geometry: o.geometry === undefined ? square(-75, 40) : o.geometry,
  properties: { event, status: "Actual", messageType: "Alert", expires: time(o.ends ?? 300), ends: null, description: o.description ?? "", affectedZones: o.zone ? [o.zone] : [] },
});
/** The weather service with these alerts; `there`: what it says for a spot, the same when left out. */
const nws = (alerts: object[], there = alerts, zone?: object) => {
  const asked: string[] = [];
  const f = async (url: string | URL | Request) => {
    asked.push(String(url));
    return Response.json(String(url).includes("/zones/") ? { geometry: zone } : { features: String(url).includes("point=") ? there : alerts });
  };
  return { f: f as typeof fetch, asked };
};

describe("the look at the page for when our server is down", () => {
  it("looks for a warning that lasts, where the weather service itself has it", async () => {
    const { f, asked } = nws([alert("Wind Advisory"), alert("Tornado Warning", { ends: 20 }), alert("Flash Flood Warning", { description: "This is a FLASH FLOOD EMERGENCY for Norman." }), alert("Flood Warning")]);
    expect(await warnedPlace(f, NOW)).toEqual({ event: "Flood Warning", lat: 40.5, lon: -74.5 });
    expect(asked.at(-1)).toBe("https://api.weather.gov/alerts/active?point=40.5,-74.5");
  });

  it("asks for the zone of one without an outline, and tells no warnings from no answer", async () => {
    const zone = "https://api.weather.gov/zones/forecast/NJZ008";
    const { f, asked } = nws([alert("Winter Storm Warning", { geometry: null, zone })], undefined, square(-80, 41));
    expect(await warnedPlace(f, NOW)).toEqual({ event: "Winter Storm Warning", lat: 41.5, lon: -79.5 });
    expect(asked).toContain(zone);
    expect(await warnedPlace(nws([alert("Wind Advisory")]).f, NOW)).toBeNull();
    await expect(warnedPlace((async () => new Response("", { status: 503 })) as typeof fetch, NOW)).rejects.toThrow("503");
    await expect(warnedPlace((async () => Response.json({})) as typeof fetch, NOW)).rejects.toThrow("no list");
    await expect(warnedPlace(nws([alert("Flood Warning")], []).f, NOW)).rejects.toThrow("no place");
  });

  it("takes no place that isn't in the warning", () => {
    const bow = { type: "Polygon" as const, coordinates: [[[0, 0], [10, 0], [10, 10], [9, 10], [9, 1], [0, 1], [0, 0]]] };
    expect(inside(bow)).toBeNull();
    expect(inside(null)).toBeNull();
  });

  it("is well when the warning stands there, or none is out", async () => {
    const spot = { event: "Flood Warning", lat: 40.5, lon: -74.5 };
    expect(await lifeboatCheck(async () => spot, async () => ({ there: true, text: "" }))).toMatchObject({ level: "ok", detail: "Shows the Flood Warning at 40.5, -74.5." });
    expect((await lifeboatCheck(async () => null)).level).toBe("ok");
    expect(await lifeboatCheck(async () => spot, async () => ({ there: false, text: "No warnings for Trenton, NJ" }))).toMatchObject({ level: "problem", detail: expect.stringContaining("It says: No warnings for Trenton") });
    expect(await lifeboatCheck(async () => spot, async () => Promise.reject(new Error("net::ERR_NAME_NOT_RESOLVED\nmore")))).toMatchObject({ level: "problem", detail: expect.stringMatching(/ERR_NAME_NOT_RESOLVED$/) });
    // The weather service's silence is no fault of the page.
    expect((await lifeboatCheck(async () => Promise.reject(new Error("the weather service answered 503")))).level).toBe("warn");
  });

  describe("twice", () => {
    beforeEach(() => void (vi.useFakeTimers(), vi.spyOn(console, "log").mockImplementation(() => {})));
    afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));
    const looks = (...levels: Check["level"][]) => vi.fn(async (): Promise<Check> => ({ name: "page", level: levels.shift()!, detail: "It." }));

    it("fails only when it's wrong again ten minutes later", async () => {
      const wrong = looks("problem", "problem");
      const run = twice(wrong);
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      expect(wrong).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect((await run).level).toBe("problem");
      const passed = twice(looks("problem", "ok"));
      await vi.advanceTimersByTimeAsync(600_000);
      expect(await passed).toMatchObject({ level: "warn", detail: "It. Ten minutes before: It." });
      const fine = looks("ok");
      await twice(fine);
      expect(fine).toHaveBeenCalledTimes(1);
    });
  });
});
