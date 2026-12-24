import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { HoursChart } from "./hours-chart";

const T0 = Date.parse("2026-12-24T18:00:00Z") / 1000;
const chart = (chance: number, code: number, bleed: boolean) => {
  const time = Array.from({ length: 48 }, (_, i) => T0 + i * 3600);
  const all = (v: number) => time.map(() => v);
  const f = { timezone: "America/Chicago", daily: { time: [T0 - 12 * 3600], sunrise: [], sunset: [] }, hourly: { time, temp: all(10), precipProb: all(chance), precip: all(0), code: all(code), isDay: all(1) } } as unknown as Forecast;
  return renderToString(createElement(HoursChart, { f, now: T0 * 1000, heading: null, bleed })).replace(/<[^>]+>/g, "");
};

it.each([true, false])("says once what the percentages are, where there are any (bleed: %s)", (bleed) => {
  expect(chart(87, 61, bleed).match(/% is the chance of rain(?! or)/g)).toHaveLength(1);
  expect(chart(87, 73, bleed)).toContain("% is the chance of rain or snow");
  expect(chart(0, 0, bleed)).not.toContain("chance");
});
