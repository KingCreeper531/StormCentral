import { expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { icyUntil } from "./icy-roads";

const H = 3_600_000;
const START = Date.parse("2026-12-25T05:00:00Z");
/** Freezing rain in the hours that end at 4, 5, 6 and 7 AM. */
const forecast = ({ temp = -1 as number | ((i: number) => number), now = -1, chance = 90, next = 3 } = {}) =>
  ({ current: { temp: now }, hourly: { time: Array.from({ length: 48 }, (_, i) => START / 1000 + i * 3600), code: Array.from({ length: 48 }, (_, i) => (i >= 4 && i <= 7 ? 66 : i === 9 ? next : 3)), precipProb: Array.from({ length: 48 }, () => chance), temp: Array.from({ length: 48 }, (_, i) => (typeof temp === "number" ? temp : temp(i))) } }) as unknown as Forecast;

it("roads may still be icy after freezing rain, as long as it hasn't thawed", () => {
  const at = START + 8.4 * H;
  expect(icyUntil(forecast(), at)).toBe(START + 7 * H);
  expect(icyUntil(forecast(), START + 6.5 * H)).toBeNull();
  expect(icyUntil(forecast({ now: 3 }), at)).toBeNull();
  expect(icyUntil(forecast({ temp: (i) => (i === 10 ? 4 : -1) }), START + 12.5 * H)).toBeNull();
  expect(icyUntil(forecast({ chance: 30 }), at)).toBeNull();
  // It falls right now, by an airport: it isn't over.
  const falling = forecast();
  expect(icyUntil({ ...falling, current: { ...falling.current, code: 66 } }, at)).toBeNull();
  // More is about to fall: the day's words and the heading have that.
  expect(icyUntil(forecast({ next: 66 }), at)).toBeNull();
  // An evening's ice is there in the morning, and through the next day.
  expect(icyUntil(forecast(), START + 40 * H)).toBe(START + 7 * H);
  expect(icyUntil(forecast(), START + 44 * H)).toBeNull();
});
