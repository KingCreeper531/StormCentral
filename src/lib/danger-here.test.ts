import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import { dangerAt } from "./danger-here";
import { US_AQI_CATEGORIES } from "./science/air";
import { underWarning } from "./science/scores";
import { forecastIcons } from "./weather/wmo";

const HOUR = 3_600_000;
const now = Date.now();
const start = now - 20 * 60_000;
const at = (h: number) => new Date(now + h * HOUR).toISOString();
const alert = (event: string, o: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "", description: "", instruction: null, sent: at(-1), effective: at(-1), expires: at(0.5), ends: at(0.5), motion: null, geometry: null, ...o }) as unknown as WeatherAlert;

describe("an hour under a warning of danger", () => {
  it("is one while a warning to act on lasts, and only then", () => {
    const tornado = alert("Tornado Warning");
    expect(dangerAt([tornado], start, now)).toBe(tornado);
    expect(dangerAt([tornado], start + HOUR, now)).toBeUndefined();
    expect(dangerAt([alert("Tornado Warning", { ends: at(-0.1), expires: at(-0.1) })], start, now)).toBeUndefined();
    const later = alert("Severe Thunderstorm Warning", { onset: at(3), ends: at(5), expires: at(5) });
    expect([0, 1, 2, 3, 4, 5].map((h) => !!dangerAt([later], start + h * HOUR, now))).toEqual([false, false, false, true, true, true]);
    for (const other of ["Tornado Watch", "Wind Advisory", "Flood Warning"]) expect(dangerAt([alert(other, { severity: "Moderate" })], start, now), other).toBeUndefined();
  });

  it("goes by the red one when there are two", () => {
    expect(dangerAt([alert("Severe Thunderstorm Warning", { rank: 200 }), alert("Tornado Warning")], start, now)?.event).toBe("Tornado Warning");
  });

  it("is never good to fly, and says why first", () => {
    const calm = { score: 100, status: "go" as const, factors: [{ key: "wind", label: "Wind", status: "go" as const, detail: "" }] };
    expect(underWarning(calm, "Warning", "Tornado Warning until 8 PM")).toMatchObject({ status: "no-go", score: 55, factors: [{ key: "warning", detail: "Tornado Warning until 8 PM" }, { key: "wind" }] });
  });
});

it("says of clean air that it's clean, not that it's a day to be outside: it knows nothing of the weather", () => {
  for (const { advice } of US_AQI_CATEGORIES) expect(advice).not.toMatch(/great|enjoy|perfect/i);
});

it("has a file for every icon a forecast can show", () => {
  expect(forecastIcons().length).toBeGreaterThan(20);
  for (const url of forecastIcons()) expect(existsSync(`public${url}`), url).toBe(true);
});
