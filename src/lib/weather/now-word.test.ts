import { expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import type { AirportNow } from "../aviation/now";
import { nowWord } from "../aviation/word";
import { translator } from "../i18n/core";
import { quietHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";
import { withNowWord } from "./now-word";

/** Boston, December 24, 11:06 PM: steady rain at 61 °F. */
const NOW = Date.parse("2026-12-25T04:06:00Z");
const HOUR = 3_600_000;
const BOSTON = { lat: 42.36, lon: -71.06 };
const forecast = (code: number, mm: number, temp = 16) => {
  const from = Date.parse("2026-12-25T04:00:00Z") / 1000;
  const n = Array.from({ length: 24 }, (_, i) => i);
  return {
    ...BOSTON, timezone: "America/New_York", fetchedAt: NOW, current: { time: NOW / 1000 - 300, code, temp, cloud: 100, isDay: 0 },
    minutely15: { time: [1, 2, 3, 4].map((k) => from + k * 900), precip: [mm, mm, mm, mm] },
    hourly: { time: n.map((i) => from + i * 3600), temp: n.map(() => temp), precip: n.map(() => 1), precipProb: n.map(() => 100), snowfall: n.map(() => 0), code: n.map(() => code), isDay: n.map(() => 0) },
    daily: { time: [from - 23 * 3600, from + 3600], tMin: [null, null], tMax: [null, null], code: [code, code], precipProbMax: [100, 100] },
  } as unknown as Forecast;
};
const airport = (falls: string, minutes = 12, lat = 42.36, lon = -71.01): AirportNow => ({ id: "KBOS", town: "Boston", lat, lon, at: NOW - minutes * 60_000, falls });
const word = (code: number, mm: number, reports: AirportNow[] = [], temp?: number) => withNowWord(forecast(code, mm, temp), NOW, nowWord(reports, BOSTON, NOW)).current.code;

it("the airport nearby has the word, and the sentence says the same", () => {
  expect([word(51, 0.4, [airport("RA")]), word(53, 0.4, [airport("-RA BR")]), word(61, 0.4, [airport("+RA")])]).toEqual([63, 61, 65]);
  const said = (reports: AirportNow[]) => quietHeading(withNowWord(forecast(51, 0.4), NOW, nowWord(reports, BOSTON, NOW)), { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW });
  expect(said([airport("RA")])).toMatch(/^Rain now\./);
  expect(said([airport("+RA")])).toMatch(/^Heavy rain now\./);
  expect(said([])).toMatch(/^Light drizzle now\./);
});
it("not from an old report, one too far, or one that can't be the place's", () => {
  expect([word(51, 0.4, [airport("RA", 70)]), word(51, 0.4, [airport("RA", 5, 42.9)]), word(61, 0.4, [airport("-SN")], 10), word(71, 0.4, [airport("RA")], -5)]).toEqual([51, 51, 61, 71]);
  // Nothing falls there, or something without a word: the forecast's stays. Thunder and ice aren't talked away.
  expect([word(61, 0.4, [airport("")]), word(61, 0.4, [airport("UP")]), word(95, 0.4, [airport("RA")]), word(66, 0.4, [airport("RA")], 0)]).toEqual([61, 61, 95, 66]);
});
it("the sky's word goes with the 15 minutes: no drizzle without any, no overcast in the rain", () => {
  expect([word(51, 0), word(3, 0.4), word(3, 1), word(3, 0.4, [], -5), word(3, 0)]).toEqual([3, 61, 63, 71, 3]);
  // An old reading isn't touched.
  const f = forecast(51, 0);
  expect(withNowWord({ ...f, current: { ...f.current, time: (NOW - 2 * HOUR) / 1000 } }, NOW, null).current.code).toBe(51);
});
