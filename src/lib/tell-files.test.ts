import { afterEach, expect, it, vi } from "vitest";
import { tellFiles } from "./tell-files";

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
  expect(kept).toEqual([at("app.js"), at("map.js")]);
});
