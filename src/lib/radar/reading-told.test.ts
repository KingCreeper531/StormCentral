import { describe, expect, it } from "vitest";
import { translator } from "../i18n/core";
import type { Reading, Strength } from "./reading";
import { Told } from "./reading-told";
import { readingWords } from "./reading-words";

const none: Reading = { here: null, broad: true, ends: null, coming: null, nearest: null, beside: null, faint: false, over: null, moving: true, heavier: false, heavierIn: null, strongIn: null, strongMay: false };
/** Every other scan or so the numbers are a little off: always the same way, so the films are. */
const WOBBLE = [1, 1.15, 0.9, 1.05, 0.85, 1.1, 0.95];

/** A storm so many miles off, west, at 40 mph. `going`: when it won't get here. Overhead for a quarter of an hour. */
function storm(miles: number, strength: Strength, frame: number, going: "here" | "past" | "away" = "here"): Partial<Reading> {
  if (miles <= 0) return miles > -10 ? { here: strength } : { nearest: { km: -miles * 1.609, deg: 90, strength, going: "away" } };
  const echo = { km: miles * 1.609, deg: 270, strength };
  const minutes = Math.round((miles / 40) * 60 * WOBBLE[frame % WOBBLE.length]!);
  return going !== "here" || minutes > 60 ? { nearest: { ...echo, going } } : { coming: { ...echo, minutes: Math.max(1, minutes) } };
}
/** What's read out of a film, a scan every two minutes: at which minute, and what. */
function watch(film: Partial<Reading>[], temp = 20): [minute: number, text: string][] {
  const by = new Told();
  const out: [number, string][] = [];
  film.forEach((r, i) => {
    // The page asks every minute; the picture is two minutes old in between.
    for (const ageMin of [0, 1]) {
      const said = readingWords({ ...none, ...r }, { clock, ageMin, temp, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator("en") });
      const now = (2 * i + ageMin) * 60_000;
      const wait = by.wait(said, now);
      if (wait === null || wait >= 60_000) continue;
      by.tell(said, now);
      out.push([2 * i + ageMin, said.text.replace(/ \(our estimate\)/, "")]);
    }
  });
  return out;
}
const miles = (from: number, to: number) => Array.from({ length: Math.round((from - to) / (4 / 3)) + 1 }, (_, i) => from - (i * 4) / 3);

/** From noon on. */
const clock = (minutes: number) => `12:${String(Math.round(minutes)).padStart(2, "0")} PM`;

describe("films: when a screen reader is told", () => {
  it("of one storm, from 55 miles off until it's over: each time half the way has gone, hail, and overhead", () => {
    const told = watch([...miles(55, -10).map((m, i) => storm(m, m < 25 ? 4 : 3, i)), ...Array<object>(10).fill({})]);
    expect(told).toMatchInlineSnapshot(`
      [
        [
          0,
          "Heavy rain 55 mi west, moving your way. It may pass close by.",
        ],
        [
          18,
          "Heavy rain 43 mi west, moving toward you.",
        ],
        [
          46,
          "Heavy rain, hail likely 24 mi west, moving toward you.",
        ],
        [
          64,
          "Heavy rain, hail likely 12 mi west, moving toward you.",
        ],
        [
          74,
          "Heavy rain, hail likely 6 mi west, moving toward you, here in about 8 minutes.",
        ],
        [
          78,
          "Heavy rain, hail likely 3 mi west, moving toward you, here in about 4 minutes.",
        ],
        [
          84,
          "Heavy rain, hail likely here now.",
        ],
        [
          103,
          "Radar shows nothing within 60 mi.",
        ],
      ]
    `);
    for (const [i, [minute]] of told.entries()) if (i) expect(minute - told[i - 1]![0]).toBeGreaterThanOrEqual(3);
  });

  it("of one that turns away: once more when that's certain, not at each scan", () => {
    const film = miles(40, 20).map((m, i) => storm(m, 3, i));
    const turned = miles(20, 14).concat(miles(20, 0).map((m) => 34 - m)).map((m, i) => storm(m, 3, i, m > 16 ? "away" : "past"));
    expect(watch([...film, ...turned])).toMatchInlineSnapshot(`
      [
        [
          0,
          "Heavy rain 40 mi west, moving toward you.",
        ],
        [
          37,
          "Heavy rain 17 mi west, moving away.",
        ],
      ]
    `);
  });

  it("of two in a row: of the second as of the first", () => {
    const one = miles(20, -12).map((m, i) => storm(m, 3, i));
    const two = miles(30, -8).map((m, i) => storm(m, 3, i));
    expect(watch([...one, ...two])).toMatchInlineSnapshot(`
      [
        [
          0,
          "Heavy rain 20 mi west, moving toward you.",
        ],
        [
          15,
          "Heavy rain 11 mi west, moving toward you.",
        ],
        [
          22,
          "Heavy rain 6 mi west, moving toward you, here in about 7 minutes.",
        ],
        [
          27,
          "Heavy rain 2 mi west, moving toward you, here in about 3 minutes.",
        ],
        [
          30,
          "Heavy rain here now.",
        ],
        [
          55,
          "Heavy rain 27 mi west, moving toward you.",
        ],
        [
          76,
          "Heavy rain 12 mi west, moving toward you.",
        ],
        [
          86,
          "Heavy rain 6 mi west, moving toward you, here in about 8 minutes.",
        ],
        [
          91,
          "Heavy rain 3 mi west, moving toward you, here in about 4 minutes.",
        ],
        [
          96,
          "Heavy rain here now.",
        ],
      ]
    `);
    // Close behind each other, with no scan between that's dry.
    expect(watch([...miles(10, -8).map((m, i) => storm(m, 3, i)), ...two])).toMatchInlineSnapshot(`
      [
        [
          0,
          "Heavy rain 10 mi west, moving toward you, here in about 15 minutes.",
        ],
        [
          8,
          "Heavy rain 5 mi west, moving toward you, here in about 6 minutes.",
        ],
        [
          12,
          "Heavy rain 2 mi west, moving toward you, here in about 3 minutes.",
        ],
        [
          16,
          "Heavy rain here now.",
        ],
        [
          35,
          "Heavy rain 27 mi west, moving toward you.",
        ],
        [
          56,
          "Heavy rain 12 mi west, moving toward you.",
        ],
        [
          66,
          "Heavy rain 6 mi west, moving toward you, here in about 8 minutes.",
        ],
        [
          71,
          "Heavy rain 3 mi west, moving toward you, here in about 4 minutes.",
        ],
        [
          76,
          "Heavy rain here now.",
        ],
      ]
    `);
  });

  it("of hail that's new, also overhead, but not each time it's back", () => {
    const over = (hail: boolean[]) => hail.map((h, i) => storm(-1, h ? 4 : 3, i));
    const minutes = (hail: boolean[]) => watch(over(hail)).map(([minute, text]) => [minute, /hail/.test(text)]);
    expect(minutes([false, true, ...Array<boolean>(20).fill(true)])).toEqual([[0, false], [3, true]]);
    expect(minutes([...Array<boolean>(10).fill(false), ...Array<boolean>(10).fill(true)])).toEqual([[0, false], [20, true]]);
    // Three hours between heavy rain and hail.
    expect(minutes(Array.from({ length: 90 }, (_, i) => i % 3 === 1))).toEqual([[0, false], [3, true]]);
    // In a second storm 25 km behind the first.
    const told = watch([...miles(15, -9).map((m, i) => storm(m, 4, i)), ...miles(15.5 - 9, 0).map((m, i) => storm(m, 4, i)), ...Array.from({ length: 6 }, (_, i) => storm(-1, 4, i))]);
    expect(told.slice(-3).map(([, text]) => text)).toEqual([expect.stringContaining("hail likely here now"), expect.stringMatching(/hail likely \d mi west/), expect.stringContaining("hail likely here now")]);
  });

  it("at most a few times of one between heavy and moderate for three hours", () => {
    expect(watch(Array.from({ length: 90 }, (_, i) => storm(15.5, [3, 3, 2, 3, 2, 2, 3][i % 7] as Strength, i))).length).toBeLessThanOrEqual(3);
  });

  it("of the near storm with its own minutes while the arrival line has a later one", () => {
    const by = new Told();
    const told: string[] = [];
    // The near one 15 minutes off, the line's 50.
    for (let minute = 0; minute <= 24; minute++) {
      const r = minute < 15 ? { coming: { km: (15 - minute) * 1.07, deg: 270, strength: 3 as const, minutes: 15 - minute } } : { here: 3 as const, ends: 10 };
      const said = readingWords({ ...none, ...r }, { clock, ageMin: 0, temp: 20, track: { title: "Rotating storm about 12:50 PM", minutes: 50 - minute, hail: false }, km: (k) => `${Math.round(k / 1.609)} mi`, t: translator("en") });
      if (by.wait(said, minute * 60_000) !== 0) continue;
      by.tell(said, minute * 60_000);
      told.push(`${minute}: ${said.text.replaceAll(" (our estimate)", "")}`);
    }
    expect(told).toEqual([
      "0: Heavy rain 10 mi west, moving toward you, here in about 15 minutes. Rotating storm about 12:50 PM.",
      "8: Heavy rain 4 mi west, moving toward you, here in about 7 minutes. Rotating storm about 12:50 PM.",
      "12: Heavy rain 2 mi west, moving toward you, here in about 3 minutes. Rotating storm about 12:50 PM.",
      "15: Heavy rain here now. Rotating storm about 12:50 PM.",
    ]);
  });

  it("not of a storm that only wobbles, or drops out of a scan", () => {
    const film = Array.from({ length: 40 }, (_, i) => (i % 7 === 3 ? {} : storm(25, 3, i)));
    expect(watch(film)).toHaveLength(1);
  });

  it("of freezing rain when it's new and when it's here, and of ordinary weather at most every half hour", () => {
    const by = new Told();
    const at = (minute: number, weather: "ice" | "rain" | "dry", minutes?: number) => {
      const said = { weather, ...(minutes !== undefined && { danger: { minutes, hail: false, ice: true } }) };
      const wait = by.wait(said, minute * 60_000);
      if (wait === 0) by.tell(said, minute * 60_000);
      return wait === null ? null : wait / 60_000;
    };
    expect([at(0, "rain"), at(2, "dry"), at(4, "rain"), at(6, "dry"), at(20, "rain"), at(30, "rain")]).toEqual([0, 0, 26, null, 10, 0]);
    expect([at(31, "ice", Infinity), at(32, "ice", 0), at(34, "ice", 0), at(36, "ice", Infinity), at(38, "ice", 0)]).toEqual([0, 2, 0, null, null]);
    // It's over once it's been away for five minutes.
    expect([at(40, "dry"), at(41, "ice", 0), at(42, "dry"), at(47, "dry")]).toEqual([5, null, 5, 0]);
  });

  it("doesn't tell again of the ice that came with a storm", () => {
    const by = new Told();
    by.tell({ weather: "storm", danger: { minutes: 0, hail: false, ice: true } }, 0);
    expect(by.wait({ weather: "ice", danger: { minutes: 0, hail: false, ice: true } }, 60_000)).toBeGreaterThan(0);
  });
});
