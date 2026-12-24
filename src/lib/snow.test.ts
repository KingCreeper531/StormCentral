import { expect, it } from "vitest";
import type { Forecast } from "./api/open-meteo";
import { snowIn, snowRanges } from "./snow";
import { formatters, UNIT_PRESETS } from "./weather/units";

const T0 = Date.parse("2026-12-24T05:00:00Z") / 1000;
const NOW = (T0 + 12 * 3600) * 1000;
/** Inches on each day, evenly over its hours. */
const forecast = (inches: number[], mixed = true) => {
  const time = Array.from({ length: 96 }, (_, i) => T0 + i * 3600);
  return { mixed, timezone: "America/New_York", daily: { time: [0, 1, 2, 3].map((d) => T0 + d * 86_400) }, hourly: { time, snowfall: time.map((t) => ((inches[Math.ceil((t - T0) / 86_400) - 1] ?? 0) * 2.54) / 24) } } as unknown as Forecast;
};
const inches = (cm: number) => cm / 2.54;

it("a range for tomorrow and the day after, wider than the amount on both sides", () => {
  const [a, b] = snowRanges(forecast([0, 7, 4]), NOW);
  expect([a!.ahead, b!.ahead]).toEqual([1, 2]);
  expect([a!.amount, a!.from, a!.to].map(inches)).toEqual([7, 0.328 * 7 - 0.244, 1.259 * 7 + 1.418].map((v) => expect.closeTo(v, 3)));
  expect([b!.amount, b!.from, b!.to].map(inches)).toEqual([4, 0.189 * 4 - 0.173, 1.329 * 4 + 1.287].map((v) => expect.closeTo(v, 3)));
});

it("nothing for today, under an inch, without snow, or where the forecast isn't the mix", () => {
  expect(snowRanges(forecast([9, 0.9, 0]), NOW)).toEqual([]);
  expect(snowRanges(forecast([]), NOW)).toEqual([]);
  expect(snowRanges(forecast([0, 7, 4], false), NOW)).toEqual([]);
});

it("nothing for a day whose hours aren't all there", () => {
  const f = forecast([0, 7, 4]);
  f.hourly.snowfall = f.hourly.snowfall.map((v, i) => (i >= 30 && i < 40 ? null : v)) as typeof f.hourly.snowfall;
  expect(snowRanges(f, NOW).map((r) => r.ahead)).toEqual([2]);
});

it("whole inches or centimeters, and no lower end when that is nothing", () => {
  expect(formatters(UNIT_PRESETS.imperial).snow(1.9 * 2.54, 10.2 * 2.54)).toEqual({ from: "2", high: "10", to: "10\u00a0in" });
  expect(formatters(UNIT_PRESETS.imperial).snow(0.4 * 2.54, 3.9 * 2.54)).toEqual({ from: null, high: "4", to: "4\u00a0in" });
  expect(formatters(UNIT_PRESETS.metric).snow(4.8, 25.9)).toEqual({ from: "5", high: "26", to: "26\u00a0cm" });
});

it("snow counts in every part of the hour it falls in", () => {
  const f = forecast([0, 7]);
  const day = (T0 + 86_400) * 1000;
  expect(snowIn(f, NOW, day)).toBe(false);
  expect(snowIn(f, day - 900_000, day + 900_000)).toBe(true);
  expect(snowIn(f, day + 86_400_000, day + 2 * 86_400_000)).toBe(false);
});
