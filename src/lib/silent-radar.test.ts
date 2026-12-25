import { expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { lostStorm } from "./silent-radar";

const HOME = { lat: 35.2226, lon: -97.4395 };
const NOW = Date.parse("2023-04-20T01:00:00Z");
const MIN = 60_000;
/** A strong storm so many km west of the place at a scan `ago` minutes back, moving east at 26 kt (0.8 km a minute). */
const storm = (radar: string, km: number, ago: number, o: Partial<StormCell> = {}) =>
  ({ id: `${radar}-A`, radar, stormId: "A", ...destination(HOME, 270, km), time: new Date(NOW - ago * MIN).toISOString(), motion: { fromDeg: 270, speedKt: 26 }, tvs: null, meso: null, maxHailIn: 1, severeHailProb: 60, hailProb: 90, maxDbz: 60, ...o }) as StormCell;
const lost = (...cells: StormCell[]) => lostStorm(cells, HOME, NOW);

it("keeps a storm in mind that was here or on its way when its radar stopped", () => {
  expect(lost(storm("TLX", 2, 22))).toEqual({ over: NOW - 22 * MIN });
  const { due } = lost(storm("TLX", 24, 22))!;
  // Thirty minutes after its scan: eight from now.
  expect((due! - NOW) / MIN).toBeCloseTo(8, 0);
  // Near, and on its way elsewhere: nothing to say of a time, and no calm sky.
  expect(lost(storm("TLX", 14, 22, { motion: { fromDeg: 90, speedKt: 26 } }))).toEqual({});
  expect(lost(storm("TLX", 14, 22, { motion: null }))).toEqual({});
});

it("lets go of it once a newer scan could show it", () => {
  // The radar sends again, without it; or another one that sees the place does.
  expect(lost(storm("TLX", 2, 22), storm("TLX", 150, 3, { id: "TLX-B" }))).toBeUndefined();
  expect(lost(storm("TLX", 2, 22), storm("INX", 200, 3))).toBeUndefined();
  // Not one far off, nor one that has stopped as well.
  expect(lost(storm("TLX", 2, 22), storm("BOX", 2_000, 3))).toEqual({ over: NOW - 22 * MIN });
  expect(lost(storm("TLX", 2, 22), storm("INX", 200, 21))).toEqual({ over: NOW - 22 * MIN });
});

it("isn't for one that is seen, is weak, far off, or was due long ago", () => {
  expect(lost(storm("TLX", 2, 19))).toBeUndefined();
  expect(lost(storm("TLX", 2, 22, { maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 42 }))).toBeUndefined();
  expect(lost(storm("TLX", 60, 22, { motion: { fromDeg: 90, speedKt: 26 } }))).toBeUndefined();
  expect(lost(storm("TLX", 24, 44, { motion: { fromDeg: 270, speedKt: 80 } }))).toBeUndefined();
});
