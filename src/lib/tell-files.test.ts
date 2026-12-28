import { existsSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { AQI_ADVICE } from "./science/aqi-advice";
import { forecastIcons, tellFiles } from "./tell-files";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("has the worker keep the files that finish after it was told of the others: the map's code is the last on a weak line", async () => {
  vi.useFakeTimers();
  const kept: string[] = [];
  const at = (file: string) => `https://app.example.com/_next/static/chunks/${file}`;
  let comes: (entries: object[]) => void = () => {};
  vi.stubGlobal("location", { origin: "https://app.example.com" });
  vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve({ active: { postMessage: (m: { keep: string[] }) => kept.push(...m.keep) } }) } });
  vi.stubGlobal("performance", { getEntriesByType: () => [{ name: at("app.js") }] });
  vi.stubGlobal("PerformanceObserver", class {
    constructor(f: (list: { getEntries: () => object[] }) => void) {
      comes = (entries) => f({ getEntries: () => entries });
    }
    observe() {}
  });
  await tellFiles(true);
  expect(kept).toEqual([at("app.js")]);
  comes([{ name: at("map.js"), workerStart: 0 }, { name: at("seen-by-the-worker.js"), workerStart: 12 }, { name: "https://tiles.example.com/1.png", workerStart: 0 }]);
  // Not while more is coming in.
  await vi.advanceTimersByTimeAsync(2_000);
  comes([{ name: at("words.js"), workerStart: 0 }]);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(kept).toEqual([at("app.js")]);
  await vi.advanceTimersByTimeAsync(1_100);
  expect(kept).toEqual([at("app.js"), at("map.js"), at("words.js")]);
});

it("has a file for every icon a forecast can show", () => {
  expect(forecastIcons().length).toBeGreaterThan(20);
  for (const url of forecastIcons()) expect(existsSync(`public${url}`), url).toBe(true);
});

it("says of clean air that it's clean, not that it's a day to be outside: it knows nothing of the weather", () => {
  for (const advice of AQI_ADVICE) expect(advice).not.toMatch(/great|enjoy|perfect/i);
});
