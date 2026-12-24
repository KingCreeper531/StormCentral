import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasEnded } from "./alerts";
import { parseWatchOutlines } from "./feeds/hazards";
import { newsFor, sinceTold } from "./alerting/told";
import type { WeatherAlert } from "./api/types";
import { cached } from "./feeds/cache";
import { clockOffset, setClock, setListClock, trueNow, trueTime } from "./feeds/true-time";

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 24, 4);
let even = 0;
let device = NOW;
/** Real time passes, on both of the device's clocks. */
const pass = (ms: number) => ((even += ms), vi.setSystemTime((device += ms)));
/** Somebody sets the clock, or (asleep) only the clock on the wall went on. */
const set = (by: number) => void vi.setSystemTime((device += by));
/** An answer our server wrote at `at`, with these headers. */
const answer = (at: number, headers: Record<string, string> = {}) => ({ headers: new Headers({ "cache-control": "private, no-store", date: new Date(at).toUTCString(), ...headers }) });

let clock: typeof import("./device-clock");
beforeEach(async () => {
  even = 0;
  vi.useFakeTimers({ now: (device = NOW), toFake: ["Date"] });
  vi.spyOn(performance, "now").mockImplementation(() => even);
  vi.stubGlobal("window", {});
  setClock(0, false);
  setListClock(0);
  vi.resetModules();
  clock = await import("./device-clock");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setClock(0, false);
});

describe("a device whose clock is wrong", () => {
  it.each([["2 hours fast", 2 * H], ["2 hours slow", -2 * H], ["a day ahead", 24 * H], ["three minutes fast", 180_000]])("goes by the server's time: %s", (_, wrong) => {
    set(wrong);
    clock.hearServer(answer(NOW), clock.moment());
    expect(Math.abs(trueNow() - NOW)).toBeLessThanOrEqual(1_000);
    expect(Math.abs(trueTime(Date.now() - 60_000) - (NOW - 60_000))).toBeLessThanOrEqual(1_000);
    expect(trueTime(0)).toBe(0);
  });

  it("isn't found where it's right, whatever the way takes, or on an answer kept on the way", () => {
    const sent = clock.moment();
    pass(20_000);
    clock.hearServer(answer(NOW + 3_000), sent);
    expect(clockOffset()).toBe(0);
    for (const headers of [{ "cache-control": "public, max-age=60" }, { age: "50" }]) clock.hearServer(answer(NOW - 2 * H, headers as unknown as Record<string, string>), clock.moment());
    clock.hearServer({ headers: new Headers({ "cache-control": "no-store" }) }, clock.moment());
    expect(clockOffset()).toBe(0);
  });

  it("learns it from the weather service's list until our server has spoken", () => {
    set(2 * H);
    clock.hearList(new Date(NOW - 60_000).toISOString());
    expect(Math.abs(trueNow() - NOW)).toBeLessThan(120_000);
    clock.hearServer(answer(NOW), clock.moment());
    clock.hearList(new Date(NOW - 5 * H).toISOString());
    expect(Math.abs(trueNow() - NOW)).toBeLessThanOrEqual(1_000);
  });

  it("hides no warning as long as nobody has told it the time", () => {
    const warning = { ends: new Date(NOW + 20 * 60_000).toISOString(), expires: "" };
    set(2 * H);
    expect(hasEnded(warning, trueNow())).toBe(false);
    clock.hearServer(answer(NOW), clock.moment());
    expect(hasEnded(warning, trueNow())).toBe(false);
    pass(21 * 60_000);
    expect(hasEnded(warning, trueNow())).toBe(true);
  });
});

describe("a warning in effect, whichever clock is wrong", () => {
  const MIN = 60_000;
  const ending = (min: number) => ({ id: "w", event: "Tornado Warning", tags: [], description: "", sent: new Date(NOW - 10 * MIN).toISOString(), vtec: "/O.NEW.KOUN.TO.W.0062.261224T0350Z-261224T0420Z/", expires: new Date(NOW + min * MIN).toISOString() }) as unknown as WeatherAlert;
  /** How far the device and our server are ahead, and whether a warning that has ended for real goes before the list has dropped it. */
  const cases: [string, device: number, server: number, goes: boolean][] = [
    ["everything right", 0, 0, true],
    ["server 2 hours fast, phone right", 0, 2 * H, true],
    ["server a day fast, phone right", 0, 24 * H, true],
    ["server a day slow, phone right", 0, -24 * H, false],
    ["phone 2 hours fast, server right", 2 * H, 0, true],
    ["phone 2 hours slow, server right", -2 * H, 0, false],
    ["phone 2 hours fast, server 2 hours slow", 2 * H, -2 * H, false],
    ["phone 2 hours slow, server 2 hours fast", -2 * H, 2 * H, false],
  ];
  it.each(cases)("is never hidden, nor told to be over: %s", (_, wrong, server, goes) => {
    set(wrong);
    clock.hearServer(answer(NOW + server), clock.moment());
    const [on, over] = [ending(20), ending(-1)];
    expect(hasEnded(on, trueNow())).toBe(false);
    expect(hasEnded(over, trueNow())).toBe(goes);
    const told = { ends: { "2026.KOUN.TO.W.0062@home": NOW + 20 * MIN }, levels: { "2026.KOUN.TO.W.0062@home": 0 } };
    expect(newsFor({ ends: {}, levels: {} }, [on], "home", trueNow())).toHaveLength(1);
    expect(sinceTold(told, [on], "home", trueNow())).toMatchObject([{ a: { id: "w" } }]);
    // A list that holds ended ones as well, from another service.
    const outline = (min: number) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-97, 35], [-96, 35], [-96, 36], [-97, 35]]] }, properties: { num: 1, type: "TOR", utc_expired: new Date(NOW + min * MIN).toISOString() } });
    const shown = (min: number) => parseWatchOutlines({ features: [outline(min)] } as unknown as Parameters<typeof parseWatchOutlines>[0], trueNow()).length;
    expect([shown(20), shown(-1)]).toEqual([1, goes ? 0 : 1]);
  });

  it("isn't hidden with both of them fast either, once the weather service's own list has told", () => {
    set(3 * H);
    clock.hearServer(answer(NOW + 2 * H), clock.moment());
    clock.hearList(new Date(NOW - MIN).toISOString());
    expect(hasEnded(ending(20), trueNow())).toBe(false);
    expect(hasEnded(ending(-10), trueNow())).toBe(true);
  });
});

describe("a clock that is set while the page is open", () => {
  it.each([["put back", 2 * H], ["put forward", -2 * H]])("tells everybody at once, without a connection too: %s", (_, wrong) => {
    set(wrong);
    clock.hearServer(answer(NOW), clock.moment());
    const told = vi.fn();
    clock.onClockChange(told);
    pass(60_000);
    expect(clock.clockWasSet()).toBe(false);
    set(-wrong);
    expect(clock.clockWasSet()).toBe(true);
    expect(told).toHaveBeenCalledTimes(1);
    expect([clockOffset(), trueNow()]).toEqual([0, NOW + 60_000]);
  });

  it("keeps the right time when a right clock is set back", () => {
    clock.hearServer(answer(NOW), clock.moment());
    set(-3 * H);
    clock.clockWasSet();
    expect(trueNow()).toBe(NOW);
  });

  it("doesn't take a night's sleep for it", () => {
    clock.hearServer(answer(NOW), clock.moment());
    set(8 * H);
    expect(clock.clockWasSet()).toBe(true); // the server is asked
    expect(trueNow()).toBe(NOW + 8 * H);
  });

  it("doesn't keep the last warnings until the old time comes round again", async () => {
    const load = vi.fn(async () => "list");
    await cached("clock-test", 60_000, load);
    pass(30_000);
    await cached("clock-test", 60_000, load);
    expect(load).toHaveBeenCalledTimes(1);
    set(-2 * H);
    await cached("clock-test", 60_000, load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
