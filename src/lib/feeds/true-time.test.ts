import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";

const REAL = Date;
const REAL_NOW = Date.now;
const TRUE = REAL.UTC(2026, 11, 24, 2, 0);
const HOUR = 3_600_000;
/** What this server's own clock says, and what the weather service's does. */
let own = 0;
let theirs = 0;
let mod: typeof import("./true-time");
const g = globalThis as { __stormcentralClock?: unknown };

/** An answer by return of post. */
const answer = (more: Record<string, string> = {}) => mod.compareClock(new Headers({ date: new REAL(theirs).toUTCString(), ...more }), own);

beforeEach(async () => {
  [own, theirs] = [TRUE, TRUE];
  REAL.now = () => own;
  delete g.__stormcentralClock;
  vi.resetModules();
  mod = await import("./true-time");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  globalThis.Date = REAL;
  REAL.now = REAL_NOW;
  delete g.__stormcentralClock;
  vi.restoreAllMocks();
});

describe("the server's clock", () => {
  it("is left alone while it's right, give or take two minutes", () => {
    expect(mod.clockState()).toBe("checking");
    for (const off of [0, 90_000, -90_000]) {
      theirs = own + off;
      answer();
      answer();
    }
    expect([mod.clockState(), Date]).toEqual(["right", REAL]);
  });

  it("goes by the weather service's at once when ours is fast, so no warning ends too soon", async () => {
    own = TRUE + 2 * HOUR;
    const warning = { properties: { id: "w", event: "Tornado Warning", messageType: "Alert", sent: new REAL(TRUE).toISOString(), expires: new REAL(TRUE + HOUR / 2).toISOString() }, geometry: null };
    const { normalizeAlerts } = await import("../alerts");
    const out = () => normalizeAlerts([warning] as unknown as Parameters<typeof normalizeAlerts>[0]).map((a: WeatherAlert) => a.event);
    expect(out()).toEqual([]);
    answer();
    expect(out()).toEqual(["Tornado Warning"]);
    expect(new Date().toISOString()).toBe("2026-12-24T02:00:00.000Z");
    expect(mod.clockState()).toEqual({ offBySeconds: 7200 });
    own += HOUR; // and still ends in time
    expect(out()).toEqual([]);
  });

  it("wants a second answer to agree before it turns the clock on", () => {
    theirs = TRUE + HOUR;
    answer();
    expect(Date.now()).toBe(TRUE);
    theirs = TRUE;
    answer();
    theirs = TRUE + HOUR;
    answer();
    expect(Date.now()).toBe(TRUE);
    answer();
    expect(Date.now()).toBe(TRUE + HOUR);
    expect(mod.clockState()).toEqual({ offBySeconds: -3600 });
  });

  it("goes back to ours once that's right again", () => {
    own = TRUE + HOUR;
    answer();
    own = TRUE;
    answer();
    answer();
    expect([Date.now(), mod.clockState()]).toEqual([TRUE, "right"]);
  });

  it("counts a slow answer and one kept on the way as what they are", () => {
    own = TRUE + 5 * 60_000; // it took five minutes to come
    mod.compareClock(new Headers({ date: new REAL(TRUE + 60_000).toUTCString() }), TRUE);
    theirs = own - 10 * 60_000;
    answer({ age: "600" });
    mod.compareClock(new Headers(), own);
    mod.compareClock(new Headers({ date: "yesterday" }), own);
    expect(mod.clockState()).toBe("right");
  });

  it("still makes dates of every kind", () => {
    own = TRUE + HOUR;
    answer();
    expect(new Date(0).getTime()).toBe(0);
    expect(new Date(2026, 0, 2).getDate()).toBe(2);
    expect(new Date() instanceof Date).toBe(true);
    expect(new REAL() instanceof Date).toBe(true);
    expect([Date.UTC(1970, 0, 1), Date.parse("1970-01-01T00:00:01Z"), typeof Date()]).toEqual([0, 1000, "string"]);
  });
});
