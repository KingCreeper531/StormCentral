import { describe, expect, it } from "vitest";
import { addDays, countRecord, luckByDays, luckOf, recordNear, whoWasCloser, type Airport, type MeasuredDay, type Said, type SavedDay } from "./forecast-record";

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
    expect(r.country[0]).toMatchObject({ n: 3, ours: { high: 3, low: 0, rain: 3 }, nws: { high: 3, low: 0, rain: 0 } });
    // Only tomorrow has been measured.
    expect(r.country.slice(1).every((l) => l.n === 0)).toBe(true);
    const dry = countRecord(all, [forecast(D, [40, 30, 50], [47, 30, 49])], [was(addDays(D, 1), 43, 30, 0)], addDays(D, 3));
    expect(dry.country[0]).toMatchObject({ n: 3, ours: { high: 3, low: 3, rain: 0 }, nws: { high: 0, low: 3, rain: 3 } });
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
    expect(r.country[6]).toMatchObject({ n: 3, ours: { high: 3, low: 3, rain: 3 }, nws: null });
    expect(whoWasCloser(r.country, "high", 1).same).toEqual([]);
  });

  it("a broken report isn't counted, a large miss of ours is", () => {
    const saved = [forecast(D, [70, 48, 0], [72, 48, 0]), forecast(addDays(D, 1), [70, 48, 0], [72, 48, 0])];
    const reports = [was(addDays(D, 1), 99, 99, 0), was(addDays(D, 2), 70, 73, 0)];
    const r = countRecord([BUF], saved, reports, addDays(D, 4));
    expect(r.airports[0]!.leads[0]!.n).toBe(1);
    // Two days ahead the same broken report is left out too, whatever was said then.
    expect(countRecord([BUF], [forecast(D, [98, 97, 0], [98, 97, 0]), saved[1]!], [was(addDays(D, 2), 99, 99, 0)], addDays(D, 4)).country[1]!.n).toBe(0);
    // Only we were far off: that's a miss, not a broken report.
    expect(countRecord([BUF], [forecast(D, [40, 30, 0], [68, 48, 0])], [was(addDays(D, 1), 70, 48, 0)], addDays(D, 3)).airports[0]!.worst).toMatchObject({ ours: 40, measured: 70 });
  });

  it("only the last 30 measured days", () => {
    const saved = Array.from({ length: 50 }, (_, i) => forecast(addDays(D, i), [40, 30, 0], [40, 30, 0]));
    const measured = Array.from({ length: 48 }, (_, i) => was(addDays(D, i + 1), i < 18 ? 60 : 40, 30, 0));
    const r = countRecord(all, saved, measured, addDays(D, 50));
    expect(r).toMatchObject({ since: D, last: addDays(D, 48), days: 30 });
    expect(r.airports[0]!.leads[0]).toMatchObject({ n: 30, ours: { high: 30 } });
  });

  it("marks the day our formula changed, while days from before it count", () => {
    const saved = Array.from({ length: 60 }, (_, i) => ({ ...forecast(addDays(D, i), [40, 30, 0], [40, 30, 0]), ...(i >= 10 && { formula: 2 }) }));
    const measured = Array.from({ length: 58 }, (_, i) => was(addDays(D, i + 1), 40, 30, 0));
    expect(countRecord(all, saved.slice(0, 22), measured.slice(0, 20), addDays(D, 22)).changes).toEqual([{ day: addDays(D, 10), formula: 2 }]);
    expect(countRecord(all, saved, measured, addDays(D, 60)).changes).toEqual([]);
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

describe("who was closer", () => {
  const lead = (ours: number, nws: number, luck = 0, n = 100) => ({ n, ours: { high: ours, low: 0, rain: 0 }, nws: { high: nws, low: 0, rain: 0 }, luck: { high: luck, low: 0, rain: 0 } });
  it("needs two points, by the same rule for both, and more than chance", () => {
    expect(whoWasCloser([lead(80, 78), lead(78, 80), lead(80, 79), lead(9, 1, 0, 10)], "high", 14)).toEqual({ ours: [1], nws: [2], same: [3] });
    expect(whoWasCloser([lead(80, 70, 9.9), lead(80, 70, 10), lead(70, 80, 9.9), lead(70, 80, 12)], "high", 14)).toEqual({ ours: [1], nws: [3], same: [2, 4] });
  });

  it("at one airport five days to none may be chance, six to none isn't", () => {
    expect(5 > luckOf(5)).toBe(false);
    expect(6 > luckOf(6)).toBe(true);
    // 15 against 7 of 22 days on which only one was right.
    expect(8 > luckOf(22)).toBe(false);
    expect(luckOf(0)).toBe(0);
  });

  it("in the country a day's airports are one draw", () => {
    // Steadily ahead is clear; as much in one single day isn't.
    expect(300 > luckByDays(Array.from({ length: 30 }, (_, i) => 10 + (i % 2)))).toBe(true);
    expect(300 > luckByDays([300, ...Array.from({ length: 29 }, () => 0)])).toBe(false);
  });

  it("calls two equally good ones the same nearly always", () => {
    let seed = 3;
    const roll = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let called = 0;
    for (let k = 0; k < 400; k++) {
      let [ours, nws, split] = [0, 0, 0];
      for (let d = 0; d < 30; d++) {
        const [a, b] = [roll() < 0.8, roll() < 0.8];
        ours += Number(a);
        nws += Number(b);
        split += Number(a !== b);
      }
      if (!whoWasCloser([lead(ours, nws, luckOf(split), 30)], "high", 14).same.length) called++;
    }
    expect(called / 400).toBeLessThan(0.05);
  });

  it("is counted with the rest: the days only one was right, and the country by days", () => {
    const saved = Array.from({ length: 20 }, (_, i) => forecast(addDays(D, i), [40, 30, 0], [i < 9 ? 50 : 40, 30, 0]));
    const r = countRecord(all, saved, Array.from({ length: 20 }, (_, i) => was(addDays(D, i + 1), 40, 30, 0)), addDays(D, 22));
    expect(r.airports[0]!.leads[0]).toMatchObject({ n: 20, ours: { high: 20 }, nws: { high: 11 }, luck: { high: luckOf(9), low: 0 } });
    expect(r.country[0]!.luck.high).toBe(luckByDays(Array.from({ length: 20 }, (_, i) => (i < 9 ? 3 : 0))));
    expect(whoWasCloser(r.country, "high", 14).ours).toContain(1);
    expect(whoWasCloser(r.country, "low", 14).same).toContain(1);
  });
});

it("how often it rained when we said about 30%, for tomorrow only", () => {
  const saved = [24, 25, 34, 35].map((p, i) => forecast(addDays(D, i), [40, 30, p], [40, 30, 0]));
  const r = countRecord([BUF], saved, [1, 2, 3, 4].map((i) => was(addDays(D, i), 40, 30, i === 2 ? 0.2 : 0)), addDays(D, 6));
  expect(r.about30).toEqual({ n: 2, rained: 1 });
});
