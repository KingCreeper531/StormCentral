import { expect, it } from "vitest";
import type { Forecast } from "../api/open-meteo";
import { DRONE_PROFILES } from "../science/scores";
import { fallsIn, skyIn } from "./hour-row";
import { flyabilityAt } from "./hourly-scores";

const START = Date.parse("2026-06-10T05:00:00Z") / 1000;
const time = Array.from({ length: 24 }, (_, i) => START + i * 3600);
const of = (source?: string) => ({ source, hourly: { time } }) as unknown as Forecast;

it("an hour's rain and icon are where its source has them", () => {
  expect([fallsIn(of(), 13), skyIn(of(), 13)]).toEqual([14, 14]);
  expect([fallsIn(of("nws"), 13), skyIn(of("nws"), 13)]).toEqual([14, 13]);
  expect([fallsIn(of("google"), 13), skyIn(of("google"), 13)]).toEqual([13, 13]);
  expect(fallsIn(of(), 23)).toBe(23); // nothing after it
});

it("the drone score is low in the hour that's wet, not in the one after it", () => {
  const all = (v: number) => time.map(() => v);
  const wet = (v: number) => time.map((_, i) => (i === 14 ? v : 0)); // from 1 to 2 PM
  const f = {
    lat: 35, lon: -97, elevation: 300, timezone: "America/Chicago",
    hourly: { time, temp: all(20), dewPoint: all(5), wind10: all(2), wind80: all(3), wind120: all(3), wind180: all(3), dir10: all(180), dir80: all(180), dir120: all(180), dir180: all(180), gust10: all(3), cloud: all(0), cloudLow: all(0), cloudMid: all(0), cloudHigh: all(0), visibility: all(20_000), code: all(0), precipProb: wet(95), precip: wet(3), isDay: all(1) },
  } as unknown as Forecast;
  const score = (i: number) => flyabilityAt(f, i, { altitudeM: 60, profile: DRONE_PROFILES[0]!, lat: 35, lon: -97 }).result.score;
  expect(score(13)).toBeLessThan(score(14)! - 20);
  expect(score(14)).toBe(score(12));
});
