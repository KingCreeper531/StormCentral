import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { overheadLine, type Speaking } from "./opening";
import { overCells } from "./storm-eta";
import { lowLiquid, mayBeNone } from "./storm-word";

const NOW = Date.parse("2026-12-28T15:00:00Z");
const HERE = { lat: 40.52, lon: -78.39 };
const echo = { id: "CCX-A1", radar: "CCX", stormId: "A1", ...HERE, time: new Date(NOW - 4 * 60_000).toISOString(), hailProb: 0, severeHailProb: 0, maxHailIn: 0, meso: null, tvs: null, vil: 3, maxDbz: 52, topKft: 11, motion: null } as StormCell;
const say = { t: (s: string) => s, now: NOW, timeZone: "America/New_York", units: {} } as unknown as Speaking;

describe("what may be no storm", () => {
  it("is a strong echo with a low top, and nothing else", () => {
    expect(mayBeNone(echo)).toBe(true);
    for (const more of [{ topKft: 15 }, { topKft: null }, { tvs: "TVS" as const }, { meso: 5 }, { maxHailIn: 0.5 }, { severeHailProb: 30 }, { maxHailIn: null }, { severeHailProb: null }]) expect(mayBeNone({ ...echo, ...more }), JSON.stringify(more)).toBe(false);
    // The radars call weak turning in the bright band a circulation, too.
    expect(mayBeNone({ ...echo, meso: 4 })).toBe(true);
  });

  it("holds for a place only when it holds for all that is over it", () => {
    const all = (...more: StormCell[]) => overCells([echo, ...more], HERE, NOW).map(mayBeNone);
    expect(all()).toEqual([true]);
    expect(all({ ...echo, id: "PBZ-B2", radar: "PBZ", topKft: 30 })).toEqual([true, false]);
    // One 30 km off doesn't count for the place.
    expect(all({ ...echo, id: "PBZ-B2", radar: "PBZ", topKft: 30, lat: 40.8 })).toEqual([true]);
  });

  it("is told as rain or snow, never as a storm nor as heavy", () => {
    for (const line of [overheadLine("surely", false, say, true), overheadLine("maybe", true, say, true)]) {
      expect(line).toMatch(/Rain or snow/);
      expect(line).not.toMatch(/storm|heavy|thunder/i);
    }
    expect(overheadLine("maybe", false, say)).toBe("A storm may be over you now.");
  });
});

describe("a storm on its way with little liquid", () => {
  const of = (...more: Partial<StormCell>[]) => lowLiquid(more.map((m) => ({ ...echo, ...m })));
  it("is what every radar has of it", () => {
    expect([of({ vil: 4 }), of({ vil: 5 }), of({ vil: 9 }), of({ vil: 10 }), of({ vil: null })]).toEqual(["least", "little", "little", null, null]);
    expect([of({ vil: 4 }, { vil: 6 }), of({ vil: 4 }, { vil: 12 }), of({ vil: 4 }, { vil: 4, meso: 5 }), of()]).toEqual(["little", null, null, null]);
    // Hail that isn't known isn't none, by any radar.
    expect([of({ vil: 4, maxHailIn: null }), of({ vil: 4 }, { vil: 4, severeHailProb: null }), of({ vil: 9, hailProb: null, maxHailIn: null, severeHailProb: null, rangeKm: 300 })]).toEqual([null, null, null]);
  });
});
