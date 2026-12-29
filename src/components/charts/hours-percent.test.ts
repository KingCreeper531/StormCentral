import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { HoursChart } from "./hours-chart";

const T0 = Date.parse("2026-12-24T18:00:00Z") / 1000;
/** One number for every hour, or the first hours' own and then 0. */
const chart = (chance: number | number[], code: number | number[], bleed: boolean, temp = 10, current: object = {}) => {
  const time = Array.from({ length: 48 }, (_, i) => T0 + i * 3600);
  const all = (v: number | number[]) => time.map((_, i) => (typeof v === "number" ? v : (v[i] ?? 0)));
  const f = { timezone: "America/Chicago", current, daily: { time: [T0 - 12 * 3600], sunrise: [], sunset: [] }, hourly: { time, temp: all(temp), precipProb: all(chance), precip: all(0), snowfall: all(0), code: all(code), isDay: all(1) } } as unknown as Forecast;
  return renderToString(createElement(HoursChart, { f, now: T0 * 1000, heading: null, bleed })).replace(/<[^>]+>/g, "");
};

it.each([true, false])("says once what the percentages are, where there are any (bleed: %s)", (bleed) => {
  expect(chart(87, 61, bleed).match(/% is the chance of rain(?! or)/g)).toHaveLength(1);
  expect(chart(87, 73, bleed)).toContain("% is the chance of rain or snow");
  expect(chart(0, 0, bleed)).not.toContain("chance");
});

it("goes by the hours that the percentages stand at: a source counts what falls as of the hour before", () => {
  const snowy = chart([0, 0, 0, 60], [3, 3, 3, 73, 3], false);
  expect(snowy).toContain("Snow");
  expect(snowy).toContain("% is the chance of rain or snow");
  // Clouds near freezing: the sentence above says "chance of snow", so this does too.
  expect(chart(23, 3, false, -2)).toContain("% is the chance of rain or snow");
  expect(chart(23, 3, false, 12)).toMatch(/% is the chance of rain(?! or)/);
  // The snow is over by "Now", and what's still to come is rain.
  expect(chart([90, 60], [73, 61], false)).toMatch(/% is the chance of rain(?! or)/);
});

it("the hour called Now has the page's own word, and the next ones the forecast's", () => {
  const first = (code: number, falls = true) => chart(90, 61, false, 2.5, { code, falls }).match(/Now\d+°, (.{0,60})/)![1]!;
  expect(first(66)).toMatch(/^Freezing rain/);
  expect(first(71)).toMatch(/^Snow/);
  expect(first(69)).toMatch(/^Rain or wet snow/);
  // Where nothing falls now its hour can still have rain.
  expect(first(3, false)).toMatch(/^Rain/);
  expect(chart(90, 61, false, 2.5, { code: 66, falls: true }).match(/Freezing rain/g)).toHaveLength(1);
});
