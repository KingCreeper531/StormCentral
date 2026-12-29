import { describe, expect, it } from "vitest";
import type { Forecast } from "./api/open-meteo";
import { COLD_ALERT, frostbiteMinutes, frostbiteSpell, officially, windChill } from "./cold";
import { fToC, MPH_TO_MS } from "./weather/units";

/** The chart of the National Weather Service: from 40 °F in steps of 5 down to -45, for each wind. */
const CHART: Record<number, number[]> = {
  5: [36, 31, 25, 19, 13, 7, 1, -5, -11, -16, -22, -28, -34, -40, -46, -52, -57, -63],
  10: [34, 27, 21, 15, 9, 3, -4, -10, -16, -22, -28, -35, -41, -47, -53, -59, -66, -72],
  20: [30, 24, 17, 11, 4, -2, -9, -15, -22, -29, -35, -42, -48, -55, -61, -68, -74, -81],
  30: [28, 22, 15, 8, 1, -5, -12, -19, -26, -33, -39, -46, -53, -60, -67, -73, -80, -87],
  45: [26, 19, 12, 5, -2, -9, -16, -23, -30, -37, -44, -51, -58, -65, -72, -79, -86, -93],
  60: [25, 17, 10, 3, -4, -11, -19, -26, -33, -40, -48, -55, -62, -69, -76, -84, -91, -98],
};
/** And its colours: how many of the 18 columns have none, 30, 10 and 5 minutes. */
const COLOURS: Record<number, [number, number, number, number]> = {
  5: [10, 6, 2, 0], 10: [9, 4, 5, 0], 15: [8, 4, 4, 2], 20: [8, 3, 4, 3], 25: [8, 2, 4, 4], 30: [7, 3, 3, 5],
  35: [7, 2, 3, 6], 40: [7, 2, 3, 6], 45: [7, 2, 2, 7], 50: [7, 2, 2, 7], 55: [6, 2, 3, 7], 60: [6, 2, 2, 8],
};
const at = (column: number) => fToC(40 - 5 * column);

describe("the official wind chill chart", () => {
  it("every number of it", () => {
    for (const [mph, row] of Object.entries(CHART)) expect(row.map((_, i) => Math.round(windChill(at(i), Number(mph) * MPH_TO_MS)))).toEqual(row);
  });
  it("every colour of it", () => {
    for (const [mph, [none, in30, in10, in5]] of Object.entries(COLOURS)) {
      const want = [...Array(none).fill(null), ...Array(in30).fill(30), ...Array(in10).fill(10), ...Array(in5).fill(5)];
      expect(want).toHaveLength(18);
      expect(want.map((_, i) => frostbiteMinutes(at(i), Number(mph) * MPH_TO_MS)), `${mph} mph`).toEqual(want);
    }
  });
  it("only within its limits: at 50 °F or less, in wind above 3 mph", () => {
    expect(windChill(fToC(51), 10)).toBeCloseTo(51);
    expect(windChill(fToC(20), 3 * MPH_TO_MS)).toBeCloseTo(20);
    expect(windChill(fToC(20), 4 * MPH_TO_MS)).toBeLessThan(19);
    // Fairbanks in still air.
    expect(frostbiteMinutes(fToC(-10), 0)).toBeNull();
    expect(frostbiteMinutes(fToC(-25), 0)).toBe(30);
  });
  it("never less danger in more wind or colder air", () => {
    const rank = (m: number | null) => (m === null ? 0 : 60 / m);
    for (let f = 20; f >= -60; f -= 1)
      for (let mph = 0; mph <= 70; mph += 0.5) {
        const here = rank(frostbiteMinutes(fToC(f), mph * MPH_TO_MS));
        expect(rank(frostbiteMinutes(fToC(f - 1), mph * MPH_TO_MS))).toBeGreaterThanOrEqual(here);
        expect(rank(frostbiteMinutes(fToC(f), (mph + 0.5) * MPH_TO_MS)), `${f} °F ${mph} mph`).toBeGreaterThanOrEqual(here);
      }
  });
});

describe("the cold of the coming hours", () => {
  const NOW = Date.parse("2026-01-22T13:00:00Z");
  /** °F for each hour from two hours ago, in 15 mph. */
  const forecast = (...f: (number | null)[]) =>
    ({ fetchedAt: NOW, hourly: { time: f.map((_, i) => NOW / 1000 + (i - 2) * 3600), temp: f.map((v) => v && fToC(v)), wind10: f.map(() => 15 * MPH_TO_MS) } }) as unknown as Forecast;
  const hour = 3_600_000;
  it("from now until the first hour out of it", () => {
    expect(frostbiteSpell(forecast(-5, -5, -5, -5, -3, 10, 12, 14), NOW)).toEqual({ from: NOW, to: NOW + 3 * hour, worst: 30, even: true });
  });
  it("at its worst, over an hour's pause, and not what comes tomorrow", () => {
    expect(frostbiteSpell(forecast(-5, -5, 10, -5, 5, -25, -5, 10, 10, 10), NOW)).toEqual({ from: NOW + hour, to: NOW + 5 * hour, worst: 10, even: false });
    expect(frostbiteSpell(forecast(...Array(16).fill(20), -20, -20), NOW)).toBeNull();
    expect(frostbiteSpell(forecast(-20, -20, 20, 20), NOW)).toBeNull();
    // A cold hour by itself doesn't hide the cold behind it.
    const [alone, behind] = [forecast(20, 20, 20, -5, 20, 20, 20, -5, -5, -5, -5, 20, 20, 20), forecast(20, 20, 20, 20, 20, 20, 20, -5, -5, -5, -5, 20, 20, 20)];
    expect(frostbiteSpell(behind, NOW)).toMatchObject({ worst: 30 });
    expect(frostbiteSpell(alone, NOW)).toEqual(frostbiteSpell(behind, NOW));
    expect(frostbiteSpell(forecast(20, 20, 20, -5, 20, 20, 20, 20, -5, 20, 20, 20, 20), NOW)).toBeNull();
  });
  it("nothing from an old forecast, or without the numbers", () => {
    expect(frostbiteSpell({ ...forecast(-20, -20, -20, -20), fetchedAt: NOW - 25 * hour }, NOW)).toBeNull();
    expect(frostbiteSpell(forecast(null, null, null), NOW)).toBeNull();
  });
  it("behind an official alert for those hours", () => {
    const alert = (event: string, from: number, to: number, description = "", instruction = "") => ({ event, description, instruction, onset: new Date(NOW + from * hour).toISOString(), effective: new Date(NOW).toISOString(), ends: new Date(NOW + to * hour).toISOString(), expires: new Date(NOW + hour).toISOString() });
    const spell = { from: NOW, to: NOW + 5 * hour };
    expect(officially([alert("Cold Weather Advisory", -3, 4)], COLD_ALERT, spell)).toBe(true);
    expect(officially([alert("Extreme Cold Warning", 1, 30)], COLD_ALERT, spell)).toBe(true);
    expect(officially([alert("Extreme Cold Watch", 20, 40)], COLD_ALERT, spell)).toBe(false);
    expect(officially([alert("Freeze Warning", -3, 4)], COLD_ALERT, spell)).toBe(false);
    // Whatever its name, when it speaks of frostbite or wind chill itself.
    const text = "Wind\nchills as low as 50 below zero could cause frostbite on exposed skin in as little as 5 minutes.";
    expect(officially([alert("Winter Weather Advisory", -3, 4, text)], COLD_ALERT, spell)).toBe(true);
    expect(officially([alert("Blizzard Warning", -3, 4, "Low wind\nchills.")], COLD_ALERT, spell)).toBe(true);
    expect(officially([alert("Winter Storm Warning", -3, 4, "Heavy snow.", "Frostbite is possible.")], COLD_ALERT, spell)).toBe(true);
    expect(officially([alert("Winter Storm Warning", 20, 40, text)], COLD_ALERT, spell)).toBe(false);
    expect(officially([alert("Winter Storm Warning", -3, 4, "Heavy snow.")], COLD_ALERT, spell)).toBe(false);
  });
});
