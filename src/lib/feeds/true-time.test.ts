import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TRUE = Date.UTC(2026, 11, 24, 2, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const NWS = "api.weather.gov";
const IEM = "mesonet.agron.iastate.edu";
let clock: typeof import("./true-time");
const g = globalThis as { __stormcentralClock?: unknown };

/** This server's clock says `own`; an answer from `host` comes by return of post, with `theirs` on it. */
const answer = (host: string, theirs: number, more: Record<string, string> = {}) => clock.compareClock(host, new Headers({ date: new Date(theirs).toUTCString(), ...more }), Date.now());
const load = async () => {
  delete g.__stormcentralClock;
  vi.resetModules();
  clock = await import("./true-time");
};
const warning = (end: number) => [{ properties: { id: "w", event: "Tornado Warning", messageType: "Alert", sent: new Date(TRUE).toISOString(), expires: new Date(end).toISOString() }, geometry: null }];
const shown = async (end: number) => (await import("../alerts")).normalizeAlerts(warning(end) as never).length;

beforeEach(async () => {
  vi.useFakeTimers({ now: TRUE });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await load();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete g.__stormcentralClock;
});

describe("the server's clock", () => {
  it("is left alone while it's right, give or take two minutes", () => {
    expect(clock.clockState()).toBe("checking");
    for (const off of [0, 90_000, -90_000]) for (const host of [NWS, IEM]) answer(host, TRUE + off);
    expect([clock.clockState(), clock.trueNow()]).toEqual(["right", TRUE]);
  });

  it("is corrected at once when it's fast, so no warning ends too soon", async () => {
    vi.setSystemTime(TRUE + 2 * HOUR);
    expect(await shown(TRUE + HOUR / 2)).toBe(0);
    answer(NWS, TRUE);
    expect(await shown(TRUE + HOUR / 2)).toBe(1);
    expect(clock.clockState()).toEqual({ offBySeconds: 7200 });
    vi.advanceTimersByTime(HOUR); // and still ends in time
    expect(await shown(TRUE + HOUR / 2)).toBe(0);
  });

  it("is put forward only when two services say the same", () => {
    vi.setSystemTime(TRUE - HOUR);
    answer(NWS, TRUE);
    answer(NWS, TRUE);
    expect(clock.trueNow()).toBe(TRUE - HOUR);
    answer(IEM, TRUE);
    expect([clock.trueNow(), clock.clockState()]).toEqual([TRUE, { offBySeconds: -3600 }]);
  });

  it("is used again once it's right", () => {
    vi.setSystemTime(TRUE + HOUR);
    answer(NWS, TRUE);
    vi.setSystemTime(TRUE);
    answer(NWS, TRUE);
    expect([clock.trueNow(), clock.clockState()]).toEqual([TRUE, "right"]);
  });
});

describe("when the weather service's own time is wrong", () => {
  it("never ends a warning: ahead of ours it isn't believed alone", async () => {
    for (let i = 0; i < 20; i++) {
      answer(NWS, Date.now() + 3 * HOUR);
      expect(await shown(TRUE + HOUR)).toBe(1);
      answer(IEM, Date.now());
      vi.advanceTimersByTime(MIN);
    }
    expect(clock.clockState()).toBe("right");
  });

  it("shows a warning longer at most until the next right answer, when an old answer comes without saying so", async () => {
    answer(NWS, TRUE - HOUR);
    expect(await shown(TRUE - MIN)).toBe(1);
    vi.advanceTimersByTime(45_000);
    answer(NWS, Date.now());
    expect([await shown(TRUE - MIN), clock.clockState()]).toEqual([0, "right"]);
  });

  it("isn't misled by an old answer that does say so, a slow one, or one without a time", () => {
    answer(NWS, TRUE - 10 * MIN, { age: "600" });
    const sentAt = Date.now();
    vi.advanceTimersByTime(5 * MIN);
    clock.compareClock(NWS, new Headers({ date: new Date(sentAt + MIN).toUTCString() }), sentAt);
    clock.compareClock(NWS, new Headers(), Date.now());
    clock.compareClock(NWS, new Headers({ date: "yesterday" }), Date.now());
    expect(clock.clockState()).toBe("right");
  });

  it("doesn't stop stored answers from being renewed", async () => {
    const { cached } = await import("./cache");
    const load = vi.fn(async () => "warnings");
    await cached("clock-test:national", 45_000, load);
    answer(NWS, TRUE - 6 * HOUR);
    expect(clock.trueNow()).toBe(TRUE - 6 * HOUR);
    vi.advanceTimersByTime(45_000);
    await cached("clock-test:national", 45_000, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("leaves everything else in the process alone", () => {
    answer(NWS, TRUE - 6 * HOUR);
    expect([Date.now(), new Date().getTime()]).toEqual([TRUE, TRUE]);
  });

  it("two hours fast doesn't take a watch in effect off the hazard map, nor off a place's list", async () => {
    const { setUpstreamTransport } = await import("./upstream");
    const { hazardsFeed } = await import("./hazards");
    const { alertsFeed } = await import("./alerts");
    vi.setSystemTime(TRUE + 2 * HOUR);
    const ends = new Date(TRUE + HOUR).toISOString();
    const outline = { type: "Feature", geometry: { type: "Polygon", coordinates: [[[-98, 34], [-96, 34], [-96, 36], [-98, 34]]] }, properties: { num: 412, type: "TOR", utc_issued: new Date(TRUE - HOUR).toISOString(), utc_expired: ends } };
    setUpstreamTransport(async (url) => {
      const { host } = new URL(url);
      answer(host, TRUE);
      if (host === NWS) return { features: [{ properties: { id: "w", event: "Tornado Watch", sent: new Date(TRUE - HOUR).toISOString(), expires: ends, parameters: {} }, geometry: null }] };
      return { features: url.includes("watch") ? [outline] : [] };
    });
    const place = (await alertsFeed.load(new URLSearchParams("lat=35&lon=-97"))) as { alerts: { event: string }[] };
    expect(place.alerts.map((a) => a.event)).toEqual(["Tornado Watch"]);
    const onMap = async () => (await hazardsFeed.load(new URLSearchParams("sources=spc"))).alerts.map((a) => a.id);
    expect(await onMap()).toEqual(["spc-ww-412"]);
    vi.setSystemTime(TRUE + 3 * HOUR + MIN); // and ends in time
    expect(await onMap()).toEqual([]);
  });
});

describe("looking back at an old storm", () => {
  // Moore, May 20, 2013: the warning went on until 3:15 PM, and the archive is at 3:00 PM.
  const THEN = Date.UTC(2013, 4, 20, 20, 0);
  const moore = { ends: "2013-05-20T20:15:00Z", expires: "2013-05-20T20:15:00Z" };
  const over = { ends: "2013-05-20T19:30:00Z", expires: "2013-05-20T19:30:00Z" };

  it("shows its warnings, whatever the page knows of today's time", async () => {
    vi.stubGlobal("window", {});
    const [{ hasEnded }, { inEffectAt }] = [await import("../alerts"), await import("../map-hazards")];
    const page = () => [hasEnded(moore, THEN), hasEnded(over, THEN), inEffectAt([moore, over], THEN, Date.now()).length];
    // Nobody has told it the time and no list has come; then a list from ten minutes ago (the Windows app never gets
    // further); then our server's word.
    expect(page()).toEqual([false, false, 1]);
    clock.setSurelyPast(-10 * MIN);
    expect(page()).toEqual([false, true, 1]);
    clock.setClock(0, true);
    expect(page()).toEqual([false, true, 1]);
    // A device whose clock is two hours slow, or fast.
    clock.setSurelyPast(2 * HOUR);
    clock.setClock(0, false);
    expect(page()[2]).toBe(1);
    clock.setClock(-2 * HOUR, true);
    expect(page()[2]).toBe(1);
    vi.unstubAllGlobals();
  });
});
