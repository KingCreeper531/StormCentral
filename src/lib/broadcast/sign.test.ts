import { describe, expect, it } from "vitest";
import { airSign, FRESH_MIN, radarAge, type SignInput } from "./sign";

const NOW = Date.parse("2026-06-01T20:00:00Z");
const MIN = 60_000;
const on: SignInput = { replay: false, held: false, playing: true, loading: false, newest: NOW - 5 * MIN, now: NOW, live: true };

describe("the sign on the picture", () => {
  it("says LIVE only over new radar while the loop runs", () => {
    expect(airSign(on)).toBe("live");
    expect(airSign({ ...on, live: false })).toBeNull();
    expect(airSign({ ...on, newest: NOW - (FRESH_MIN + 1) * MIN })).toBeNull();
    expect(airSign({ ...on, newest: null })).toBeNull();
  });
  it("says REPLAY, PAUSED or that the picture is held, also with the LIVE sign off", () => {
    for (const live of [true, false]) {
      expect(airSign({ ...on, live, replay: true })).toBe("replay");
      expect(airSign({ ...on, live, replay: true, playing: false })).toBe("replay");
      expect(airSign({ ...on, live, playing: false })).toBe("paused");
      expect(airSign({ ...on, live, held: true })).toBe("held");
    }
  });
  it("keeps the date of an old storm on a picture that is held", () => {
    expect(airSign({ ...on, replay: true, held: true })).toBe("replay");
  });
  it("doesn't call a loop that is still loading paused", () => {
    expect(airSign({ ...on, playing: false, loading: true, newest: null })).toBeNull();
  });
});

describe("how old the radar is", () => {
  it("is said in minutes, then hours, then days", () => {
    expect(radarAge(NOW - 20_000, NOW)).toEqual({ unit: "now", n: 0 });
    expect(radarAge(NOW - 5 * MIN, NOW)).toEqual({ unit: "min", n: 5 });
    expect(radarAge(NOW - 89 * MIN, NOW)).toEqual({ unit: "min", n: 89 });
    expect(radarAge(NOW - 120 * MIN, NOW)).toEqual({ unit: "hours", n: 2 });
    expect(radarAge(NOW - 3 * 24 * 60 * MIN, NOW)).toEqual({ unit: "days", n: 3 });
    expect(radarAge(NOW + 30 * MIN, NOW)).toEqual({ unit: "ahead", n: 30 });
  });
});
