import { beforeEach, describe, expect, it, vi } from "vitest";
import { clockOffset, setClock, trueNow } from "../feeds/true-time";
import { translator } from "../i18n/core";
import { keepLoop, KEPT_MS, keptLoop, oldLook, oldWords, takeKeptClock } from "./last-loop";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const NOW = Date.parse("2026-12-24T02:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const US = "conus_bref_qcd";
const keep = (layer: string, ...min: number[]) => keepLoop({ layer, times: min.map(ago) }, NOW);
const kept = (layer = US, now = NOW) => keptLoop([layer], now)?.times;
beforeEach(() => {
  store.clear();
  setClock(0, false);
});

describe("the last loop", () => {
  it("is there for the last three, and of the national radar's two the newer one", () => {
    keep(US, 10, 4);
    keep("klwx_sr_bref", 3);
    expect([kept(), kept("klwx_sr_bref"), kept("alaska_bref_qcd")]).toEqual([[ago(10), ago(4)], [ago(3)], undefined]);
    keep("USCOMP-N0Q", 60, 5);
    expect(keptLoop([US, "USCOMP-N0Q"], NOW)!.layer).toBe(US);
    keep("USCOMP-N0Q", 1);
    expect(keptLoop([undefined, US, "USCOMP-N0Q"], NOW)!.times).toEqual([ago(60), ago(5), ago(1)]);
    keep("ktlx_sr_bref", 2);
    expect([kept(), kept("klwx_sr_bref"), kept("ktlx_sr_bref")]).toEqual([undefined, [ago(3)], [ago(2)]]);
  });

  it("keeps the older scans of a longer loop, once each", () => {
    keep(US, 80, 40, 4);
    keep(US, 40, 4, 2);
    expect(kept()).toEqual([ago(80), ago(40), ago(4), ago(2)]);
  });

  it("knows how its pictures were asked for, and starts anew when that changes", () => {
    keepLoop({ layer: US, times: [ago(10)], small: true }, NOW);
    expect(keptLoop([US], NOW)).toEqual({ layer: US, times: [ago(10)], small: true });
    keepLoop({ layer: US, times: [ago(4)], small: false }, NOW);
    expect(keptLoop([US], NOW)).toEqual({ layer: US, times: [ago(4)], small: false });
  });

  it("goes after two hours, and stays small", () => {
    keep(US, 10);
    expect(kept(US, NOW + KEPT_MS)).toBeUndefined();
    for (let m = 600; m >= 0; m -= 2) keepLoop({ layer: US, times: [ago(m)] }, NOW - m * 60_000);
    expect([...store.values()].join("").length).toBeLessThan(2_600);
  });

  it("loses its colors after 20 minutes, and isn't shown after two hours", () => {
    expect([0, 14, 20, 21, 120, 121].map((m) => oldLook(NOW - m * 60_000, NOW))).toEqual(["color", "color", "color", "gray", "gray", "gone"]);
  });

  it("says its age, which grows, and never less than there is to say", () => {
    const t = translator("en");
    const says = (min: number, offline = true) => oldWords(NOW - min * 60_000, NOW, offline, t);
    expect(says(1)).toMatch(/^Last radar: 1 minute old, no connection\./);
    expect(says(14)).toBe("Last radar: 14 minutes old, no connection. Elsewhere the map may stay empty.");
    expect(says(75)).toBe("Last radar: 1 h 15 min old, no connection. In gray, as the rain has moved since. Elsewhere the map may stay empty.");
    expect(says(121)).toBe("No connection. The last radar is over 2 hours old and isn't shown.");
    expect(says(14, false)).toBe("Last radar: 14 minutes old, loading a newer one.");
  });

  it("knows how old it is on a phone that is slow, by what our server said of its clock while there was one", () => {
    vi.useFakeTimers({ now: NOW - 90 * 60_000 });
    setClock(90 * 60_000, true);
    keepLoop({ layer: US, times: [ago(10)] });
    // Opened anew an hour later, in the dead zone: nobody tells the time.
    setClock(0, false);
    vi.setSystemTime(NOW - 30 * 60_000);
    takeKeptClock();
    expect(oldWords(Date.parse(keptLoop([US])!.times[0]!), trueNow(), true, translator("en"))).toMatch(/^Last radar: 1 h 10 min old/);
    // What a server has said since counts, and a clock that nobody vouched for isn't kept as right.
    setClock(0, true);
    takeKeptClock();
    expect(clockOffset()).toBe(0);
    store.clear();
    setClock(0, false);
    keep(US, 1);
    expect([...store.values()].join()).not.toContain("clock");
    vi.useRealTimers();
  });

  it("doesn't call a scan from the future new: the clock is slow, and nobody knows how old it is", () => {
    const t = translator("en");
    expect([oldLook(NOW + 4 * 60_000, NOW), oldLook(NOW + 30 * 60_000, NOW)]).toEqual(["color", "gray"]);
    expect(oldWords(NOW + 30 * 60_000, NOW, true, t)).toBe("Last radar: no connection, and its age isn't known. Elsewhere the map may stay empty.");
  });

  it("puts up with storage that is broken, from an earlier version or not there", () => {
    for (const text of ["{nonsense", `{"layer":"${US}","times":["${ago(4)}"]}`, "[null,{}]"]) {
      store.set("stormcentral:last-loop", text);
      expect(kept()).toBeUndefined();
    }
    keep(US, 1);
    expect(kept()).toEqual([ago(1)]);
    vi.stubGlobal("localStorage", undefined);
    expect(kept()).toBeUndefined();
    expect(() => keep(US, 1)).not.toThrow();
  });
});
