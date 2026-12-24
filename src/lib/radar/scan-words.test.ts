import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import { scanAge, spotWords, type NotedFrame } from "./scan-words";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const MIN = 60_000;
const moment = { now: NOW, timeZone: "America/Chicago", archived: false };
const say = (f: Partial<NotedFrame>, lang: "en" | "es" = "en", at = moment) => scanAge({ time: NOW - 4 * MIN, ...f }, at, translator(lang)).replace(/\u202f|\u00a0/g, " ");

describe("scanAge", () => {
  it("gives a scan's age, the newest or an older one", () => {
    expect(say({})).toBe("Scan 4 min ago.");
    expect(say({ time: NOW - 38 * MIN })).toBe("Scan 38 min ago.");
    expect(say({ time: NOW - 67 * MIN })).toBe("Scan 1 h 7 min ago.");
    expect(say({ time: NOW - 10_000 })).toBe("Scan less than a minute ago.");
    expect(say({ approximate: true })).toBe("Scan about 4 min ago.");
  });

  it("doesn't count down to a scan when the device's clock is behind", () => {
    expect(say({ time: NOW + 3 * MIN })).toBe("Scan less than a minute ago.");
  });

  it("says that a forecast is one", () => {
    const later = { time: NOW + 20 * MIN, forecast: true };
    expect(say({ ...later, nowcast: true })).toMatch(/^Our forecast for 4:20 PM.*, not a scan\.$/);
    expect(say(later)).toMatch(/^Model forecast for 4:20 PM.*, not a scan\.$/);
  });

  it("gives the time for a past date", () => {
    expect(say({}, "en", { ...moment, archived: true })).toMatch(/^Scan from 3:56 PM/);
  });

  it("says it in Spanish", () => {
    expect(say({}, "es")).toBe("Escaneo de hace 4 min.");
    expect(say({}, "es", { ...moment, archived: true })).toMatch(/^Escaneo de las 3:56/);
    expect(say({ time: NOW + 20 * MIN, forecast: true, nowcast: true }, "es")).toMatch(/^Nuestro pronóstico para las 4:20.*, no un escaneo\.$/);
  });

  it("ends in one full stop after a Spanish time", () => {
    const at = { now: NOW, timeZone: "America/Chicago", archived: true };
    expect(scanAge({ time: NOW }, at, translator("es"))).toMatch(/[^.]\.$/);
    expect(scanAge({ time: NOW }, at, translator("en"))).toMatch(/[^.]\.$/);
  });
});

describe("spotWords", () => {
  const miles = (km: number) => `${(km * 0.621).toFixed(1)} mi`;
  const km = (n: number) => `${n} km`;
  const scan = { time: NOW };

  it("gives the size in the person's units, and more for one radar alone", () => {
    expect(spotWords(scan, false, miles, translator("en"))).toBe("Radar isn't exact to a street: a spot is about 0.6 mi wide.");
    expect(spotWords(scan, true, km, translator("en"))).toBe("Radar isn't exact to a street: a spot can be 1 km wide or more.");
    expect(spotWords(scan, true, km, translator("es"))).toBe("El radar no distingue calles: un punto puede medir 1 km o más.");
  });

  it("gives the model's own, larger, for its forecast, and the radar's for ours, which is made from its scans", () => {
    expect(spotWords({ ...scan, forecast: true }, false, km, translator("en"))).toBe("It isn't exact to a street: a spot is about 3 km wide.");
    expect(spotWords({ ...scan, forecast: true, nowcast: true }, false, km, translator("en"))).toBe("Radar isn't exact to a street: a spot is about 1 km wide.");
  });
});
