import { describe, expect, it } from "vitest";
import { mayCallEmpty, tellsOf } from "./tells";

const NOW = Date.UTC(2026, 11, 28, 20);
const MIN = 60_000;
const read = (o = {}) => ({ readAt: NOW - 2 * MIN, madeAt: null, unread: 0, undrawn: 0, ...o });
const tells = (r: Parameters<typeof tellsOf>[0]) => tellsOf(r, 30 * MIN, NOW).is;

describe("what can be said of a country's warnings", () => {
  it("only a list that is new, whole and drawn is whole", () => {
    expect(tells(read())).toBe("whole");
    expect(tells(undefined)).toBe("without");
    expect(tells(read({ readAt: 0 }))).toBe("silent");
    expect(tells(read({ readAt: NOW - 31 * MIN }))).toBe("old");
    expect(tells(read({ unread: 1 }))).toBe("partial");
    expect(tells(read({ undrawn: 1 }))).toBe("partial");
  });

  it("goes by the older of the two times: a list that stands still is old, however often we get it", () => {
    expect(tellsOf(read({ madeAt: NOW - 90 * MIN }), 30 * MIN, NOW)).toEqual({ is: "old", asOf: NOW - 90 * MIN });
    expect(tellsOf(read({ madeAt: NOW + 90 * MIN }), 30 * MIN, NOW)).toEqual({ is: "whole", asOf: NOW - 2 * MIN });
  });

  it("calls a place empty only when every country in reach has said so", () => {
    const whole = tellsOf(read(), 30 * MIN, NOW);
    expect(mayCallEmpty([whole, whole])).toBe(true);
    for (const r of [undefined, read({ readAt: 0 }), read({ undrawn: 1 }), read({ readAt: NOW - 31 * MIN })]) expect(mayCallEmpty([whole, tellsOf(r, 30 * MIN, NOW)])).toBe(false);
    expect(mayCallEmpty([])).toBe(false);
  });
});
