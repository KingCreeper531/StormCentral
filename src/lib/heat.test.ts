import { describe, expect, it } from "vitest";
import type { Forecast } from "./api/open-meteo";
import { HEAT_ALERT, heatSpell, sunlight, wbgt } from "./heat";
import { cToF, fToC } from "./weather/units";

describe("wet-bulb globe temperature", () => {
  // Against the program of Liljegren and Argonne National Laboratory itself, for hours of last summer: °C.
  it.each([
    [30.2, 86, 0.73, 1011.7, 987, 82.9, 36.44],
    [36.0, 53, 1.24, 1013.0, 779, 70.7, 36.04],
    [35.1, 7, 2.36, 839.6, 802, 50.9, 25.06],
    [27.9, 20, 9.28, 836.3, 966, 64.3, 20.73],
    [32.3, 64, 0.14, 1011.0, 354, 55.2, 32.65],
    [27.2, 89, 0.14, 1014.0, 59, 5.1, 27.50],
    [31.7, 17, 7.7, 826.8, 845, 54.8, 22.91],
    [27.0, 86, 1.78, 1015.7, 411, 34.0, 29.10],
  ])("%s °C, humidity %s, wind %s m/s, %s hPa, %s W/m², sun at %s°: %s", (tempC, humidity, wind, pressure, sun, sunHeight, want) => {
    expect(Math.abs(wbgt({ tempC, humidity, wind, pressure, sun, sunHeight }) - want)).toBeLessThan(0.2);
  });
  it("falls with wind and in the shade", () => {
    const noon = { tempC: 33, humidity: 55, wind: 3, pressure: 1010, sun: 850, sunHeight: 65 };
    expect(wbgt({ ...noon, wind: 8 })).toBeLessThan(wbgt(noon) - 0.5);
    expect(wbgt({ ...noon, sun: 0 })).toBeLessThan(wbgt(noon) - 2);
    // Without sun and in saturated air all three show the same.
    expect(wbgt({ ...noon, sun: 0, humidity: 100 })).toBeCloseTo(33, 0);
  });
  it("clouds take light away, never all of it", () => {
    expect(sunlight(60, 0)).toBeGreaterThan(850);
    expect(sunlight(60, 100) / sunlight(60, 0)).toBeCloseTo(0.61, 2);
    expect(sunlight(-5, 0)).toBe(0);
  });
});

describe("the heat of the day", () => {
  const MIDNIGHT = Date.parse("2026-07-28T05:00:00Z") / 1000;
  /** Houston: `high` °F at 3 PM, 15 less at night. */
  const forecast = (high: number) => {
    const time = Array.from({ length: 60 }, (_, i) => MIDNIGHT + i * 3600);
    const temp = time.map((_, i) => fToC(high - 7.5 + 7.5 * Math.cos(((i - 15) / 12) * Math.PI)));
    return { lat: 29.98, lon: -95.36, elevation: 30, timezone: "America/Chicago", fetchedAt: MIDNIGHT * 1000, hourly: { time, temp, rh: temp.map((c) => 52 + (fToC(high) - c) * 4), wind10: time.map(() => 3), cloud: time.map(() => 20), surfacePressure: time.map(() => null) }, daily: { time: [0, 1, 2].map((d) => MIDNIGHT + d * 86_400) } } as unknown as Forecast;
  };
  const at = (h: number) => (MIDNIGHT + h * 3600) * 1000;
  it("the hours of the red or black flag, in sun and shade", () => {
    const spell = heatSpell(forecast(97), at(8))!;
    expect(spell.flag).toBe("black");
    expect(cToF(spell.sun)).toBeGreaterThanOrEqual(90);
    expect(cToF(spell.shade)).toBeLessThan(cToF(spell.sun) - 4);
    expect(spell.from).toBeGreaterThan(at(8));
    expect(spell.to).toBeLessThanOrEqual(at(20));
    expect(heatSpell(forecast(80), at(8))).toBeNull();
  });
  it("not tomorrow's in the evening", () => {
    expect(heatSpell(forecast(97), at(22))).toBeNull();
    expect(heatSpell({ ...forecast(97), fetchedAt: at(31) }, at(31))).not.toBeNull();
  });
  it("knows the alerts about heat", () => {
    for (const e of ["Heat Advisory", "Extreme Heat Warning", "Excessive Heat Watch"]) expect(HEAT_ALERT.test(e)).toBe(true);
    expect(HEAT_ALERT.test("Severe Weather Statement")).toBe(false);
  });
});
