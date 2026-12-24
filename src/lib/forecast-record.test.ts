import { describe, expect, it } from "vitest";
import { addDays, countRecord, recordNear, whoWasCloser, type Airport, type MeasuredDay, type Said, type SavedDay } from "./forecast-record";

const BUF: Airport = { id: "BUF", name: "Buffalo Airport", state: "NY", lat: 42.94, lon: -78.74 };
const ROC: Airport = { id: "ROC", name: "Rochester Airport", state: "NY", lat: 43.12, lon: -77.67 };
const PHX: Airport = { id: "PHX", name: "Phoenix Airport", state: "AZ", lat: 33.43, lon: -112 };
const all = [BUF, ROC, PHX];
const week = (s: Said): Said[] => Array.from({ length: 7 }, () => s);
const forecast = (day: string, ours: Said, nws: Said, at = all): SavedDay => ({ day, saved: [`${day}T14:20:00Z`], calls: 0, ours: Object.fromEntries(at.map((a) => [a.id, week(ours)])), nws: Object.fromEntries(at.map((a) => [a.id, week(nws).map((s, i) => (i < 6 ? s : null))])) });
const was = (day: string, high: number, low: number, rain: number, at = all): MeasuredDay => ({ day, read: "", at: Object.fromEntries(at.map((a) => [a.id, [high, low, rain] as const])) as MeasuredDay["at"] });
const D = "2026-12-26";

describe("counting", () => {
  it("within 3° is close, 4° isn't; 50% says rain, and a hundredth of an inch is rain", () => {
    const r = countRecord(all, [forecast(D, [40, 30, 50], [44, 27, 49])], [was(addDays(D, 1), 43, 34, 0.01)], addDays(D, 3));
    expect(r.country[0]).toEqual({ n: 3, ours: { high: 3, low: 0, rain: 3 }, nws: { high: 3, low: 0, rain: 0 } });
    // Only tomorrow has been measured.
    expect(r.country.slice(1).every((l) => l.n === 0)).toBe(true);
    const dry = countRecord(all, [forecast(D, [40, 30, 50], [47, 30, 49])], [was(addDays(D, 1), 43, 30, 0)], addDays(D, 3));
    expect(dry.country[0]).toEqual({ n: 3, ours: { high: 3, low: 3, rain: 0 }, nws: { high: 0, low: 3, rain: 3 } });
  });

  it("counts a case only when both forecasts and the measurement are there", () => {
    const s = forecast(D, [40, 30, 0], [40, 30, 0]);
    s.nws.BUF![0] = null;
    delete s.ours.ROC;
    const r = countRecord(all, [s], [was(addDays(D, 1), 40, 30, 0)], addDays(D, 3));
    expect(r.airports.map((a) => a.leads[0]!.n)).toEqual([0, 0, 1]);
    expect(countRecord(all, [forecast(D, [40, 30, 0], [40, 30, 0])], [was(addDays(D, 1), 40, 30, 0, [PHX])], addDays(D, 3)).country[0]!.n).toBe(1);
  });

  it("seven days ahead is ours alone", () => {
    const r = countRecord(all, [forecast(D, [40, 30, 0], [40, 30, 0])], [was(addDays(D, 7), 40, 30, 0)], addDays(D, 9));
    expect(r.country[6]).toEqual({ n: 3, ours: { high: 3, low: 3, rain: 3 }, nws: null });
    expect(whoWasCloser(r.country, "high", 1).same).toEqual([]);
  });

  it("only the last 30 measured days", () => {
    const saved = Array.from({ length: 50 }, (_, i) => forecast(addDays(D, i), [40, 30, 0], [40, 30, 0]));
    const measured = Array.from({ length: 48 }, (_, i) => was(addDays(D, i + 1), i < 18 ? 70 : 40, 30, 0));
    const r = countRecord(all, saved, measured, addDays(D, 50));
    expect(r).toMatchObject({ since: D, last: addDays(D, 48), days: 30 });
    expect(r.airports[0]!.leads[0]).toMatchObject({ n: 30, ours: { high: 30 } });
  });

  it("a day without a forecast is a gap that says so, today isn't one yet", () => {
    const failed: SavedDay = { day: addDays(D, 1), saved: [], calls: 30, ours: {}, nws: {}, trouble: ["Open-Meteo: 429 from api.open-meteo.com"] };
    const r = countRecord(all, [forecast(D, [40, 30, 0], [40, 30, 0]), failed, forecast(addDays(D, 3), [40, 30, 0], [40, 30, 0])], [was(addDays(D, 1), 40, 30, 0), was(addDays(D, 2), 40, 30, 0)], addDays(D, 4));
    expect(r.gaps).toEqual([{ day: addDays(D, 1), why: "Open-Meteo: 429 from api.open-meteo.com" }, { day: addDays(D, 2), why: "The job didn't run." }]);
    // Nothing for the day after a gap by the shortest way, and nothing made up.
    expect(r.country[0]!.n).toBe(3);
    expect(r.days).toBe(1);
  });

  it("before the first forecast there's nothing, and before the first measurement only the day it began", () => {
    expect(countRecord(all, [], [], D)).toMatchObject({ since: null, last: null, days: 0, gaps: [] });
    expect(countRecord(all, [forecast(D, [40, 30, 0], [40, 30, 0])], [], D)).toMatchObject({ since: D, last: null, days: 0 });
  });

  it("our worst miss is for tomorrow, high or low", () => {
    const saved = [forecast(D, [40, 30, 0], [41, 31, 0]), forecast(addDays(D, 1), [40, 30, 0], [42, 32, 0])];
    const r = countRecord([BUF], saved, [was(addDays(D, 1), 45, 30, 0), was(addDays(D, 2), 40, 19, 0)], addDays(D, 4));
    expect(r.airports[0]!.worst).toEqual({ day: addDays(D, 2), what: "low", ours: 30, nws: 32, measured: 19 });
  });
});

describe("near a place", () => {
  const file = countRecord(all, [forecast(D, [40, 30, 0], [40, 30, 0])], [], D);
  it("the nearest airports first, and none that is far away", () => {
    const r = recordNear(file, { lat: 42.89, lon: -78.88 });
    expect(r.near.map((a) => a.id)).toEqual(["BUF", "ROC"]);
    expect(r.near[0]!.distanceKm).toBeCloseTo(12.7, 0);
    expect(r.places).toBe(3);
    expect(r).not.toHaveProperty("airports");
    expect(recordNear(file, { lat: 47, lon: -100 }).near).toEqual([]);
  });
});

it("one is called closer from two points on, by the same rule for both", () => {
  const lead = (ours: number, nws: number, n = 100) => ({ n, ours: { high: ours, low: 0, rain: 0 }, nws: { high: nws, low: 0, rain: 0 } });
  expect(whoWasCloser([lead(80, 78), lead(78, 80), lead(80, 79), lead(9, 1, 10)], "high", 14)).toEqual({ ours: [1], nws: [2], same: [3] });
});
