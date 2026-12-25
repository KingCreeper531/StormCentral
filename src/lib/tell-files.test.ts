import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { AQI_ADVICE } from "./science/aqi-advice";
import { forecastIcons } from "./tell-files";

it("has a file for every icon a forecast can show", () => {
  expect(forecastIcons().length).toBeGreaterThan(20);
  for (const url of forecastIcons()) expect(existsSync(`public${url}`), url).toBe(true);
});

it("says of clean air that it's clean, not that it's a day to be outside: it knows nothing of the weather", () => {
  for (const advice of AQI_ADVICE) expect(advice).not.toMatch(/great|enjoy|perfect/i);
});
