import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "./api/types";
import { isPast, setClock } from "./feeds/true-time";
import { keepWarnings, readKeptWarnings } from "./kept-warnings";

const NOW = Date.parse("2026-05-20T23:42:00Z");
const NORMAN = ["alerts", "local", 35.223, -97.439];
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const list = (...ends: number[]) => ({ updated: at(0), alerts: ends.map((min, i) => ({ id: `${i}`, event: "Tornado Warning", sent: at(-10), ends: at(min), expires: at(min) }) as unknown as WeatherAlert) }) as AlertsResponse;

let saved: Record<string, string>;
beforeEach(() => {
  saved = {};
  vi.stubGlobal("window", { localStorage: saved });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setClock(0, false);
});

it("gives back the warnings of the place that was open last, with the time they're from", () => {
  keepWarnings(NORMAN, NOW, list(20));
  expect(readKeptWarnings(NORMAN, NOW + 5 * 60_000)).toEqual({ key: "alerts,local,35.223,-97.439", at: NOW, clock: 0, data: { ...list(20), old: 1 } });
  expect(readKeptWarnings(["alerts", "local", 36.154, -95.993], NOW)).toBeNull();
});

it("knows of none once they're all over", () => {
  keepWarnings(NORMAN, NOW, list(5, 20));
  expect(readKeptWarnings(NORMAN, NOW + 19 * 60_000)).not.toBeNull();
  expect(readKeptWarnings(NORMAN, NOW + 21 * 60_000)).toBeNull();
});

it("lets a kept warning end while the page is open without a signal, by what was known of the clock", () => {
  setClock(-10 * 60_000, true); // ten minutes fast
  keepWarnings(NORMAN, NOW, list(20));
  setClock(0, false); // the page is opened anew
  expect(isPast(NOW + 20 * 60_000, NOW + 40 * 60_000)).toBe(false);
  expect(readKeptWarnings(NORMAN, NOW + 25 * 60_000)).not.toBeNull();
  expect([25, 31].map((min) => isPast(NOW + 20 * 60_000, NOW + (min - 10) * 60_000))).toEqual([false, true]);
  // Our server has told it since: that counts.
  setClock(0, true);
  readKeptWarnings(NORMAN, NOW + 15 * 60_000);
  expect(isPast(NOW + 20 * 60_000, NOW + 21 * 60_000)).toBe(true);
});

it("never says that there were none, and forgets a warning that was cancelled", () => {
  keepWarnings(NORMAN, NOW, list(20));
  keepWarnings(NORMAN, NOW + 60_000, list());
  expect(readKeptWarnings(NORMAN, NOW + 60_000)).toBeNull();
});

it("doesn't trust a time from the future, nor what isn't whole, and does without a store", () => {
  keepWarnings(NORMAN, NOW + 10 * 60_000, list(20));
  expect(readKeptWarnings(NORMAN, NOW)).toBeNull();
  for (const text of ["{", "null", "{}", '{"key":"alerts,local,35.223,-97.439","at":1}']) {
    saved["stormcentral:warnings"] = text;
    expect(readKeptWarnings(NORMAN, NOW), text).toBeNull();
  }
  vi.stubGlobal("window", { get localStorage() { throw new Error("blocked"); } });
  expect(() => keepWarnings(NORMAN, NOW, list(20))).not.toThrow();
  expect(readKeptWarnings(NORMAN, NOW)).toBeNull();
});
