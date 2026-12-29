import { describe, expect, it } from "vitest";
import { counts, mayCallEmpty, onItsWay, tellsOf } from "./tells";

const NOW = Date.UTC(2026, 11, 28, 20);
const MIN = 60_000;
const LIST = { lateMs: 30 * MIN, quietDays: 30 };
const read = (o = {}) => ({ readAt: NOW - 2 * MIN, madeAt: null, unread: 0, undrawn: 0, newestAt: NOW - 60 * MIN, ...o });
const tells = (r: Parameters<typeof tellsOf>[0]) => tellsOf(r, LIST, NOW).is;

describe("what can be said of a country's warnings", () => {
  it("only a list that is new, whole and drawn is whole", () => {
    expect(tells(read())).toBe("whole");
    expect(tells(undefined)).toBe("without");
    expect(tells(read({ readAt: 0 }))).toBe("silent");
    expect(tellsOf(read({ readAt: 0 }), LIST, NOW, true).is).toBe("looking");
    expect(mayCallEmpty([{ is: "whole", asOf: NOW }, { is: "looking" }])).toBe(false);
    expect(tells(read({ readAt: NOW - 31 * MIN }))).toBe("old");
    expect(tells(read({ unread: 1 }))).toBe("partial");
    expect(tells(read({ undrawn: 1 }))).toBe("partial");
  });

  it("a country that never answered, or not for a day, isn't counted among those we have", () => {
    const old = (hours: number) => ({ is: "old", asOf: NOW - hours * 60 * MIN }) as const;
    expect([{ is: "silent" } as const, old(25), old(23), { is: "looking" } as const].map((c) => counts(c, NOW))).toEqual([false, false, true, true]);
  });

  it("a list kept from before the server started is an old one, however new, until its source has answered", () => {
    expect(tellsOf(read(), LIST, NOW, true, true)).toEqual({ is: "old", asOf: NOW - 2 * MIN, looking: true });
    expect(tellsOf(read(), LIST, NOW, false, true)).toEqual({ is: "old", asOf: NOW - 2 * MIN });
    // No country may be called empty by it, and pages ask again soon only while an answer is on its way.
    expect(mayCallEmpty([tellsOf(read(), LIST, NOW, true, true)])).toBe(false);
    expect([{ is: "old", looking: true as const }, { is: "old" }, { is: "looking" }, { is: "silent" }].map(onItsWay)).toEqual([true, false, true, false]);
  });

  it("goes by the older of the two times: a list that stands still is old, however often we get it", () => {
    expect(tellsOf(read({ madeAt: NOW - 90 * MIN }), LIST, NOW)).toEqual({ is: "old", asOf: NOW - 90 * MIN });
    expect(tellsOf(read({ madeAt: NOW + 90 * MIN }), LIST, NOW)).toEqual({ is: "whole", asOf: NOW - 2 * MIN });
  });

  it("takes a list without a word for weeks for nobody's silence: Albania's has been empty since 2020", () => {
    expect(tells(read({ newestAt: null }))).toBe("quiet");
    expect(tells(read({ newestAt: NOW - 31 * 86_400_000 }))).toBe("quiet");
    // Something is in it, though nobody could read what, nor of when: not empty.
    expect(tellsOf(read({ newestAt: null, unread: 1 }), LIST, NOW)).toEqual({ is: "partial", asOf: NOW - 2 * MIN, unread: true, undrawn: false });
    expect(tells(read({ newestAt: NOW - 31 * 86_400_000, unread: 1 }))).toBe("quiet");
    // One that says itself that it was made anew, and is empty, is an answer.
    expect(tellsOf(read({ newestAt: null }), { ...LIST, quietDays: null }, NOW).is).toBe("whole");
  });

  it("calls a place empty only when every country in reach has said so", () => {
    const whole = tellsOf(read(), LIST, NOW);
    expect(mayCallEmpty([whole, whole])).toBe(true);
    for (const r of [undefined, read({ readAt: 0 }), read({ undrawn: 1 }), read({ readAt: NOW - 31 * MIN })]) expect(mayCallEmpty([whole, tellsOf(r, LIST, NOW)])).toBe(false);
    expect(mayCallEmpty([])).toBe(false);
  });
});
