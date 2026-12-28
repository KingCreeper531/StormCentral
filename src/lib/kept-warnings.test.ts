import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "./api/types";
import { isPast, setClock } from "./feeds/true-time";
import { keepWarnings, readKeptWarnings } from "./kept-warnings";

const NOW = Date.parse("2026-05-20T23:42:00Z");
const NORMAN = ["alerts", "local", 35.223, -97.439];
const HERE = { lat: 35.223, lon: -97.439 };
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
  expect(readKeptWarnings(NORMAN, HERE, NOW + 5 * 60_000)).toEqual({ key: "alerts,local,35.223,-97.439", at: NOW, clock: 0, data: { ...list(20), old: 1 } });
  expect(readKeptWarnings(["alerts", "local", 36.154, -95.993], { lat: 36.154, lon: -95.993 }, NOW)).toBeNull();
});

it("takes the saved forecast's room on a full device", () => {
  saved["stormcentral:queries"] = "a long forecast";
  const full = new Proxy(saved, {
    set(all, key: string, text: string) {
      if ("stormcentral:queries" in all) throw new DOMException("full", "QuotaExceededError");
      all[key] = text;
      return true;
    },
  });
  vi.stubGlobal("window", { localStorage: full });
  keepWarnings(NORMAN, NOW, list(20));
  expect(readKeptWarnings(NORMAN, HERE, NOW)).not.toBeNull();
});

it("takes a warning that was cancelled away on a device without any room, and puts up with storage that's blocked", () => {
  keepWarnings(NORMAN, NOW, list(20));
  vi.stubGlobal("window", { localStorage: new Proxy(saved, { set: () => { throw new DOMException("full", "QuotaExceededError"); } }) });
  // One that can't be written leaves the last one: too long is better than missing.
  keepWarnings(NORMAN, NOW, list(20, 30));
  expect(readKeptWarnings(NORMAN, HERE, NOW)).not.toBeNull();
  keepWarnings(NORMAN, NOW, list());
  expect(readKeptWarnings(NORMAN, HERE, NOW)).toBeNull();
  vi.stubGlobal("window", Object.defineProperty({}, "localStorage", { get: () => { throw new DOMException("no", "SecurityError"); } }));
  expect(() => keepWarnings(NORMAN, NOW, list())).not.toThrow();
});

it("knows of none once they're all over", () => {
  keepWarnings(NORMAN, NOW, list(5, 20));
  expect(readKeptWarnings(NORMAN, HERE, NOW + 19 * 60_000)).not.toBeNull();
  expect(readKeptWarnings(NORMAN, HERE, NOW + 21 * 60_000)).toBeNull();
});

it("lets a kept warning end while the page is open without a signal, by what was known of the clock", () => {
  setClock(-10 * 60_000, true); // ten minutes fast
  keepWarnings(NORMAN, NOW, list(20));
  setClock(0, false); // the page is opened anew
  expect(isPast(NOW + 20 * 60_000, NOW + 40 * 60_000)).toBe(false);
  expect(readKeptWarnings(NORMAN, HERE, NOW + 25 * 60_000)).not.toBeNull();
  expect([25, 31].map((min) => isPast(NOW + 20 * 60_000, NOW + (min - 10) * 60_000))).toEqual([false, true]);
  // Our server has told it since: that counts.
  setClock(0, true);
  readKeptWarnings(NORMAN, HERE, NOW + 15 * 60_000);
  expect(isPast(NOW + 20 * 60_000, NOW + 21 * 60_000)).toBe(true);
});

it("never says that there were none, and forgets a warning that was cancelled", () => {
  keepWarnings(NORMAN, NOW, list(20));
  keepWarnings(NORMAN, NOW + 60_000, list());
  expect(readKeptWarnings(NORMAN, HERE, NOW + 60_000)).toBeNull();
});

it("doesn't trust a time from the future, nor what isn't whole, and does without a store", () => {
  keepWarnings(NORMAN, NOW + 10 * 60_000, list(20));
  expect(readKeptWarnings(NORMAN, HERE, NOW)).toBeNull();
  for (const text of ["{", "null", "{}", '{"key":"alerts,local,35.223,-97.439","at":1}']) {
    saved["stormcentral:warnings"] = text;
    expect(readKeptWarnings(NORMAN, HERE, NOW), text).toBeNull();
  }
  vi.stubGlobal("window", { get localStorage() { throw new Error("blocked"); } });
  expect(() => keepWarnings(NORMAN, NOW, list(20))).not.toThrow();
  expect(readKeptWarnings(NORMAN, HERE, NOW)).toBeNull();
});

it("lets one without an end go six hours after its message has run out, also beside another", () => {
  const flood = { id: "flood", event: "Flood Warning", sent: at(-10), ends: null, expires: at(300), vtec: "/O.NEW.KOUN.FL.W.0012.260520T2330Z-000000T0000Z/" } as unknown as WeatherAlert;
  keepWarnings(NORMAN, NOW, { updated: at(0), alerts: [flood] });
  const after = (h: number) => readKeptWarnings(NORMAN, HERE, NOW + h * 3_600_000)?.data.alerts.map((a) => a.id) ?? null;
  expect([10, 12, 40 * 24].map(after)).toEqual([["flood"], null, null]);
  keepWarnings(NORMAN, NOW, { updated: at(0), alerts: [flood, ...list(24 * 60).alerts] });
  expect([10, 12].map(after)).toEqual([["flood", "0"], ["0"]]);
});

it("goes along with somebody on the road while they're in the warning's outline, and leaves out what it can't tell", () => {
  const box = (w: number, e: number) => ({ type: "Polygon", coordinates: [[[w, 35], [e, 35], [e, 35.5], [w, 35.5], [w, 35]]] });
  const [holds, passed, county] = list(20, 20, 20).alerts;
  keepWarnings(NORMAN, NOW, { updated: at(0), alerts: [{ ...holds!, geometry: box(-97.6, -97.3) }, { ...passed!, geometry: box(-97.6, -97.42) }, county!] as WeatherAlert[] });
  const there = (lon: number) => readKeptWarnings(["alerts", "local", 35.223, lon], { lat: 35.223, lon }, NOW + 3 * 60_000);
  expect(there(-97.415)?.data).toMatchObject({ alerts: [{ id: "0" }], partial: true, elsewhere: true, old: 1 });
  // A few steps on, the county is the same.
  expect(there(-97.44)?.data.alerts.map((a) => a.id)).toEqual(["0", "1", "2"]);
  expect(there(-97.2)).toBeNull();
  expect(readKeptWarnings(NORMAN, HERE, NOW)?.data.partial).toBeUndefined();
});
