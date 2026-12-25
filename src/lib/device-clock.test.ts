import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasEnded } from "./alerts";
import { parseWatchOutlines } from "./feeds/hazards";
import { newsFor } from "./alerting/told";
import { sinceTold } from "./alerting/told-more";
import type { WeatherAlert } from "./api/types";
import { cached } from "./feeds/cache";
import { clockOffset, setClock, setListClock, setSurelyPast, trueNow, trueTime } from "./feeds/true-time";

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
  setSurelyPast(null);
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

describe("who is believed", () => {
  const ending = { ends: new Date(NOW + 10 * 60_000).toISOString(), expires: "" };

  it.each(["localhost", "127.0.0.1", "[::1]"])("isn't the Windows app's own server, which has the same wrong clock: only the weather service's list (%s)", (hostname) => {
    vi.stubGlobal("location", { hostname });
    const list = new Date(NOW - 60_000).toISOString();
    // 15 minutes fast: the list can't tell that from a pause, and nothing is hidden.
    set(15 * 60_000);
    clock.hearServer(answer(device), clock.moment());
    clock.hearList(list);
    expect(hasEnded(ending, trueNow())).toBe(false);
    set(2 * H - 15 * 60_000);
    clock.hearServer(answer(device), clock.moment());
    clock.hearList(list);
    expect(hasEnded(ending, trueNow())).toBe(false);
    expect(Math.abs(trueNow() - NOW)).toBeLessThan(120_000);
  });

  it("is the weather service's list in the Windows app: a warning goes a few minutes after its end, also when no new list comes", () => {
    vi.stubGlobal("location", { hostname: "localhost" });
    const hear = () => clock.hearServer(answer(device), clock.moment());
    hear();
    expect(hasEnded({ ends: new Date(NOW - 60 * 60_000).toISOString(), expires: "" }, trueNow())).toBe(false); // nobody said a thing
    clock.hearList(new Date(NOW - 3 * 60_000).toISOString());
    const over = () => (hear(), clock.lookAtClock(), hasEnded(ending, trueNow()));
    pass(9 * 60_000);
    expect(over()).toBe(false);
    pass(3 * 60_000);
    expect(over()).toBe(false);
    pass(60_000);
    expect(over()).toBe(true);
  });

  it("counts on from when a list was first heard: the same one again and again, from a server without its source, holds nothing up", () => {
    vi.stubGlobal("location", { hostname: "localhost" });
    const same = new Date(NOW - 60_000).toISOString();
    for (let min = 0; min <= 12; min++) {
      clock.hearList(same);
      expect(hasEnded(ending, trueNow()), `${min} min`).toBe(min >= 11);
      pass(60_000);
    }
  });

  it("nor does the Windows app bring one back after a night's sleep, or drop one when a slow clock is put right", () => {
    vi.stubGlobal("location", { hostname: "localhost" });
    clock.hearList(new Date(NOW - 60_000).toISOString());
    set(8 * H);
    clock.lookAtClock();
    expect(hasEnded(ending, trueNow())).toBe(true);
    set(-10 * H); // 2 hours slow now, and heard anew
    clock.lookAtClock();
    clock.hearList(new Date(NOW - 60_000).toISOString());
    set(2 * H);
    clock.lookAtClock();
    expect(hasEnded(ending, trueNow())).toBe(false);
  });

  it("isn't our server where its time is later than the weather service's list allows", () => {
    const list = new Date(NOW - 60_000).toISOString();
    clock.hearList(list);
    clock.hearServer(answer(NOW + H), clock.moment());
    expect(trueNow()).toBe(NOW);
    // The other way round: the list comes second.
    clock.hearServer(answer(NOW + H), clock.moment());
    clock.hearList(list);
    expect(trueNow()).toBe(NOW);
    // A device that is slow itself is still put right.
    set(-H);
    clock.hearServer(answer(NOW), clock.moment());
    clock.hearList(list);
    expect(Math.abs(trueNow() - NOW)).toBeLessThanOrEqual(1_000);
  });

  it("isn't a hotel network's login page, whatever time it has: it ends no warning", () => {
    for (const wrong of [H, 24 * H, -H]) {
      clock.hearServer(answer(NOW + wrong, { "content-type": "text/html" }), clock.moment());
      expect(hasEnded(ending, trueNow())).toBe(false);
    }
  });
});

describe("a device that slept", () => {
  const woken = () => {
    const woke = vi.fn();
    clock.onWake(woke);
    return woke;
  };

  it("is noticed at the next look, whatever the browser says, and what's known from before then is old", () => {
    const woke = woken();
    const before = Date.now();
    pass(10_000);
    set(3 * H);
    clock.lookAtClock();
    expect(woke).toHaveBeenCalledTimes(1);
    expect([clock.sleptSince(before), clock.sleptSince(0), clock.sleptSince(Date.now())]).toEqual([true, false, false]);
    pass(2_000);
    clock.lookAtClock();
    expect(woke).toHaveBeenCalledTimes(1);
    expect(clock.sleptSince(Date.now() - 1_000)).toBe(false);
  });

  it("isn't one that slept for less than a minute, or whose clock was put right or set back", () => {
    const woke = woken();
    set(50_000);
    clock.lookAtClock();
    // Two hours slow, known, and set right.
    set(-2 * H);
    clock.lookAtClock();
    clock.hearServer(answer(device + 2 * H), clock.moment());
    set(2 * H);
    clock.lookAtClock();
    expect(woke).not.toHaveBeenCalled();
  });

  it("doesn't take the answers of a clock that was set back afterwards for old ones", () => {
    set(2 * H);
    clock.lookAtClock();
    set(-2 * H);
    clock.lookAtClock();
    pass(1_000);
    expect(clock.sleptSince(Date.now())).toBe(false);
  });

  it("is noticed by the looks that are missing where the even clock goes on in sleep (Windows), not by a background page's minute", () => {
    const woke = woken();
    pass(3 * H);
    clock.lookAtClock(); // nobody watched: there are no looks to miss
    const { look, stop } = clock.watchClock(() => {});
    look();
    pass(61_000);
    look();
    expect(woke).not.toHaveBeenCalled();
    pass(3 * H);
    look();
    expect(woke).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("a page that looks after its clock", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: device });
    vi.spyOn(performance, "now").mockImplementation(() => even);
  });
  /** Seconds go by, and the page looks every 15. */
  const go = async (sec: number, look: () => void, each = () => {}) => {
    for (let i = 1; i <= sec; i++) {
      even += 1_000;
      await vi.advanceTimersByTimeAsync(1_000);
      each();
      if (i % 15 === 0) look();
    }
  };

  it("loads everything anew once a minute at most, however little the answers agree on the time", async () => {
    let asked = 0;
    // Every answer loaded anew says something else than the one before.
    const reload = vi.fn(() => {
      for (let i = 0; i < 10; i++) clock.hearServer(answer(Date.now() - (asked++ % 2 ? 0 : H / 2)), clock.moment());
    });
    const { look, stop } = clock.watchClock(reload);
    reload();
    await go(30, look);
    expect(reload).toHaveBeenCalledTimes(2);
    await go(180, look);
    expect(reload.mock.calls.length).toBeLessThanOrEqual(5);
    stop();
  });

  it("asks at once when the clock went forward, by sleep or by hand", async () => {
    const at: number[] = [];
    vi.stubGlobal("fetch", async () => (at.push(even), answer(Date.now())));
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    clock.hearServer(answer(Date.now()), clock.moment());
    const { look, stop } = clock.watchClock(() => {});
    await go(60, look);
    expect(at).toEqual([]);
    vi.setSystemTime(Date.now() + 8 * H);
    look();
    await go(60, look);
    expect(at).toEqual([61_000]);
    stop();
  });

  it("asks at no fixed moment, less and less often without an answer, and no more once it has one", async () => {
    const at: number[] = [];
    let up = false;
    vi.stubGlobal("fetch", async () => {
      at.push(even);
      if (!up) throw new TypeError("Failed to fetch");
      return answer(Date.now());
    });
    vi.spyOn(Math, "random").mockReturnValue(0.6);
    const { look, stop } = clock.watchClock(() => {});
    look();
    await go(600, look);
    expect(at[0]).toBe(3_000);
    expect(at.length).toBeLessThanOrEqual(6);
    up = true;
    await go(600, look);
    const asked = at.length;
    await go(600, look);
    expect(at.length).toBe(asked);
    stop();
  });
});

describe("a clock that is set while the page is open", () => {
  it.each([["put back", 2 * H], ["put forward", -2 * H]])("tells everybody at once, without a connection too: %s", (_, wrong) => {
    set(wrong);
    clock.hearServer(answer(NOW), clock.moment());
    const told = vi.fn();
    clock.onClockChange(told);
    pass(60_000);
    clock.lookAtClock();
    expect(told).not.toHaveBeenCalled();
    set(-wrong);
    clock.lookAtClock();
    expect(told).toHaveBeenCalledTimes(1);
    expect([clockOffset(), trueNow()]).toEqual([0, NOW + 60_000]);
  });

  it("keeps the right time when a right clock is set back", () => {
    clock.hearServer(answer(NOW), clock.moment());
    set(-3 * H);
    clock.lookAtClock();
    expect(trueNow()).toBe(NOW);
  });

  it("doesn't take a night's sleep for it", () => {
    clock.hearServer(answer(NOW), clock.moment());
    set(8 * H);
    clock.lookAtClock();
    expect(trueNow()).toBe(NOW + 8 * H);
  });

  it("doesn't bring last night's warning back on a phone that wakes without a connection", () => {
    const lastNight = { ends: new Date(NOW + 20 * 60_000).toISOString(), expires: "" };
    clock.hearServer(answer(NOW), clock.moment());
    set(8 * H);
    clock.lookAtClock();
    expect(hasEnded(lastNight, trueNow())).toBe(true);
    pass(60_000);
    clock.lookAtClock();
    expect(hasEnded(lastNight, trueNow())).toBe(true);
  });

  it("is believed when it's set forward by hand without a connection, which looks the same, until the server says otherwise", () => {
    const warning = { ends: new Date(NOW + 20 * 60_000).toISOString(), expires: "" };
    clock.hearServer(answer(NOW), clock.moment());
    set(2 * H);
    clock.lookAtClock();
    expect(hasEnded(warning, trueNow())).toBe(true); // the loss that's accepted (ARCHITECTURE.md)
    clock.hearServer(answer(NOW), clock.moment());
    expect(hasEnded(warning, trueNow())).toBe(false);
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

it("isn't taken for fast by an archive's list, which keeps the time of the last one before the outage", () => {
  const listChanged = new Date(NOW - 90 * 60_000).toISOString();
  clock.hearAnswer({ from: "iem", listChanged });
  expect(clockOffset()).toBe(0);
  clock.hearAnswer({ listChanged });
  expect(clockOffset()).toBeLessThan(-80 * 60_000);
});
