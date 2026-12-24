import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { Forecast } from "../api/open-meteo";
import { translator } from "../i18n/core";
import { dayDetail, dayLimit, hourDetail, hourLimit } from "./forecast-detail";
import { hourWord } from "./hour-word";
import { UNIT_PRESETS } from "./units";
import { skyName } from "./hour-row";

vi.stubEnv("TZ", "America/Chicago");
const H = 3600;
const START = Date.parse("2026-12-24T06:00:00Z") / 1000; // midnight in Norman
const NOW = (START + 12 * H) * 1000;
interface Shape { pop?: number; mm?: number | null; cm?: number; c?: number; code?: number; source?: string; mixed?: true }
function forecast({ pop = 87, mm = 1, cm = 0, c = 12, code = 63, source, mixed = source ? undefined : true }: Shape = {}): Forecast {
  const time = Array.from({ length: 96 }, (_, i) => START + i * H);
  const all = <T>(v: T) => time.map(() => v);
  const days = (v: number) => [v, v, v, v];
  return {
    timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: NOW, source, mixed, current: { time: NOW / 1000 },
    hourly: { time, temp: all(c), feelsLike: all(c - 3), precipProb: all(pop), precip: all(mm), snowfall: all(cm), code: all(code), wind10: all(5.4), gust10: all(11.2), dir10: all(180) },
    daily: { time: [0, 1, 2, 3].map((d) => START + d * 24 * H), code: days(code), tMax: days(15), tMin: days(5), precipProbMax: days(pop), precipSum: days((mm ?? 0) * 24), windMax: days(6), gustMax: days(12) },
  } as unknown as Forecast;
}
const say = (lang: "en" | "es" = "en", units: keyof typeof UNIT_PRESETS = "imperial", warned = false) => ({ warned, t: translator(lang), units: { ...UNIT_PRESETS[units] }, now: NOW });
const text = (d: { title: string; lines: string[] }) => [d.title, ...d.lines].join(" | ").replace(/[\u202f\u00a0]/g, " ");
const at3 = (s?: Shape, ...o: Parameters<typeof say>) => text(hourDetail(forecast(s), 15, say(...o)));

describe("the word for how hard it rains", () => {
  const word = (s?: Shape) => hourWord(forecast(s), 15);
  it("is light only where that was measured to be right often enough", () => {
    expect(word()).toBe("light");
    expect(word({ mm: 2 })).toBeNull();
    expect(word({ c: 20 })).toBeNull(); // warm air: a shower passes by, or pours
    expect(word({ pop: 19 })).toBeNull();
    expect(word({ mm: null })).toBeNull();
    expect(word({ code: 95 })).toBeNull();
    expect(word({ code: 65 })).toBeNull();
    expect(word({ cm: 0.9, c: -3, code: 71 })).toBe("light");
    expect(word({ cm: 1, c: -3, code: 73 })).toBeNull();
  });
  it("isn't said of real rain with a little snow in it, nor of rain that may freeze", () => {
    expect(word({ mm: 6, cm: 0.3, c: 2 })).toBeNull();
    expect(word({ c: -2 })).toBeNull();
    expect(word({ c: -2, cm: 0.3, code: 3 })).toBe("light"); // snow, behind clouds in the icon
  });
  it("is never said of six-hour amounts, or of a source nobody measured", () => {
    for (const source of ["nws", "google", "ecmwf"]) expect(word({ source })).toBeNull();
  });
  it("isn't for ice, nor for a snow code without its snow", () => {
    expect(word({ code: 66, c: 1 })).toBeNull();
    expect(word({ code: 73, c: -3, mm: 6 })).toBeNull();
  });
});

describe("a tapped hour", () => {
  it("says everything about it", () => {
    expect(at3()).toBe("3 PM: Rain | 87% chance of rain from 3 to 4 PM. | Most likely light, usually no more than 0.1 in. | 54°, feels like 48°. | Wind 12 mph from the south, gusts to 25 mph.");
    expect(at3({ pop: 40 })).toContain("If it rains, most likely light, usually no more than 0.1 in.");
    expect(at3({ mm: 6 })).toContain("It may be heavy. | Usually no more than 0.3 in.");
    expect(at3({ mm: 3 })).toContain("| Usually no more than 0.2 in.");
  });
  it("says nothing of how hard it will be under a warning", () => {
    expect(at3({}, "en", "imperial", true)).toBe("3 PM: Rain | 87% chance of rain from 3 to 4 PM. | 54°, feels like 48°. | Wind 12 mph from the south, gusts to 25 mph.");
    expect(at3({ mm: 6 }, "en", "imperial", true)).not.toContain("heavy");
    expect(at3({ cm: 0.5, c: -3, code: 71 }, "en", "imperial", true)).not.toContain("light");
    expect(text(dayDetail(forecast(), 1, say("en", "imperial", true)))).not.toMatch(/no more than/);
  });
  it("sets no limit to a cloudburst", () => {
    expect(at3({ mm: 40 })).toContain("It may be heavy. | 54°");
  });
  it("calls rain with a little snow in it rain", () => {
    expect(at3({ mm: 6, cm: 0.3, c: 2 })).toMatch(/chance of rain .* \| It may be heavy\./);
  });
  it("now is about the hour we're in, not the one that's over", () => {
    const f = forecast();
    f.hourly.precipProb[13] = 30;
    const at = { ...say(), now: NOW + 25 * 60_000 };
    expect(text(hourDetail(f, 12, at))).toMatch(/^Now: Rain \| 30% chance of rain from noon to 1 PM\./);
    expect(text(hourDetail({ ...f, source: "google" }, 12, at))).toContain("87% chance of rain from noon to 1 PM");
  });
  it("in Spanish and in millimetres", () => {
    expect(at3({ mm: 3, pop: 50 }, "es", "metric")).toMatch(/50% de probabilidad de lluvia de 3 a 4 p\.\s?m\. \| Si llueve, por lo general no más de 8 mm\. .*desde el sur/);
  });
  it("gives no amount where none is known by the hour, and no 0%", () => {
    expect(at3({ source: "nws" })).not.toMatch(/ in\b/);
    expect(at3({ source: "ecmwf" })).toContain("The forecast has about 0.04 in for the hour.");
    expect(at3({ pop: 0, mm: 0, code: 1 })).toBe("3 PM: Mostly clear | Little chance of rain. | 54°, feels like 48°. | Wind 12 mph from the south, gusts to 25 mph.");
  });
  it("Google's hour begins at its time", () => {
    expect(at3({ source: "google" })).toContain("from 3 to 4 PM");
  });
  it("calls snow by its name, without a depth nobody could check", () => {
    expect(at3({ cm: 0.5, c: -3, code: 71 })).toMatch(/^3 PM: Snow \| 87% chance of snow from 3 to 4 PM\. \| If it snows, most likely light\. \| 27°/);
  });
});

it("the sky's name claims no strength", () => {
  expect([61, 65, 53, 82, 75, 67, 86, 3, 95].map(skyName)).toEqual(["Rain", "Rain", "Drizzle", "Showers", "Snow", "Freezing rain", "Snow showers", "Overcast", "Thunderstorm"]);
});

describe("a tapped day", () => {
  const day = (i: number, s?: Shape) => text(dayDetail(forecast(s), i, say()));
  it("has the whole day's rain, today only what is to come", () => {
    // 12 hours of 1 mm are left of today.
    expect(day(0)).toBe("Today: Rain | 87% chance of rain in the rest of the day. | Usually no more than 0.75 in. | High 59°, low 41°. | Wind up to 13 mph, gusts to 27 mph.");
    expect(day(1, { pop: 30 })).toContain("Friday, December 25: Rain | 30% chance of rain. | If it rains, usually no more than 1.5 in.");
  });
  it("a trace of snow doesn't take the rain's amount away, real snow does", () => {
    const f = forecast({ pop: 30 });
    f.hourly.snowfall[30] = 0.14;
    expect(text(dayDetail(f, 1, say()))).toContain("If it rains, usually no more than 1.5 in.");
    f.hourly.snowfall.fill(0.5, 25, 49);
    expect(text(dayDetail(f, 1, say()))).not.toMatch(/ in\b/);
  });
  it("leaves out an amount that hours are missing from", () => {
    expect(day(1, { mm: null })).not.toMatch(/ in\b/);
  });
});

it("the limits grow with the amount, and with warm air", () => {
  expect([0, 2, 5].map((mm) => hourLimit(mm, 10) / 25.4)).toEqual([0.1, 0.2, 0.3]);
  expect([0, 2, 5].map((mm) => hourLimit(mm, 25) / 25.4)).toEqual([0.2, 0.3, 0.5]);
  expect(dayLimit(25.4, 1) / 25.4).toBeCloseTo(1.46);
  expect(dayLimit(25.4, 5) / 25.4).toBeCloseTo(1);
  expect(dayLimit(55, 5)).toBe(55);
});
