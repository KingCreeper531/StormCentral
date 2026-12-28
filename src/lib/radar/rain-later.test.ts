import { expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { moreLater } from "./rain-later";

it("has more to come only with likely rain in one of the three hours after this one", () => {
  const now = Date.parse("2026-12-28T15:20:00Z");
  /** Rain and its chance by hour, from the one we're in (3 to 4 PM UTC). */
  const later = (precip: (number | null)[], chance: (number | null)[] = precip.map(() => 90)) =>
    moreLater({ hourly: { time: precip.map((_, i) => Date.parse("2026-12-28T16:00:00Z") / 1000 + i * 3600), precip, precipProb: chance } } as unknown as Forecast, now);
  expect([later([2, 0, 0, 0, 0]), later([2, 1, 0, 0, 0]), later([0, 0, 0, 1, 0]), later([0, 0, 0, 0, 3])]).toEqual([false, true, true, false]);
  expect([later([2, 1, 1, 1], [90, 40, 49, 10]), later([2, 1, 0, 0], [null, null, null, null]), later([null, null, null, null]), later([])]).toEqual([false, true, false, false]);
});
