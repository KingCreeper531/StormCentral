import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { Forecast } from "../api/open-meteo";
import { translator } from "../i18n/core";
import { dayLimit } from "./amounts";
import { dayDetail, hourDetail, hourLimit, spoken } from "./forecast-detail";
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
    // By the page's own word where something falls, and only the hour we're in.
    const now = (code: number, i = 12) => text(hourDetail({ ...f, current: { ...f.current, code, falls: true } }, i, at));
    expect(now(66)).toMatch(/^Now: Freezing rain \| 30% chance of freezing rain/);
    expect(now(69)).toMatch(/^Now: Rain or wet snow \| 30% chance of rain or snow/);
    expect(now(66, 13)).not.toMatch(/freezing/i);
  });
  it("in Spanish and in millimetres", () => {
    expect(at3({ mm: 3, pop: 50 }, "es", "metric")).toMatch(/50% de probabilidad de lluvia de 3 a 4 p\.\s?m\. \| De ligera a moderada, según el pronóstico\. \| Si llueve, por lo general no más de 5 mm\. .*desde el sur/);
  });
  it("gives no amount where none is known by the hour, and no 0%", () => {
    expect(at3({ source: "nws" })).not.toMatch(/ in\b/);
    expect(at3({ source: "ecmwf" })).toContain("The forecast has about 0.04 in for the hour.");
    expect(at3({ pop: 0, mm: 0, code: 1 })).toBe("3 PM: Mostly clear | No rain expected. | 54°, feels like 48°. | Wind 12 mph from the south, gusts to 25 mph.");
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
    expect(day(0)).toBe("Today: Rain | 87% chance of rain in the rest of the day. | Mostly light. | The forecast has about 0.5 in. | Usually no more than 0.75 in. | High 59°, low 41°. | Wind up to 13 mph, gusts to 27 mph.");
    expect(day(1, { pop: 30 })).toContain("Friday, December 25: Rain | 30% chance of rain. | Mostly light. | The forecast has about 0.9 in. | If it rains, usually no more than 1.5 in.");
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
  expect([0, 2, 5].map((mm) => hourLimit(mm, 10, "in"))).toEqual([0.1, 0.2, 0.3]);
  expect([0, 2, 5].map((mm) => hourLimit(mm, 25, "mm"))).toEqual([5, 8, 12]);
  expect(dayLimit(25.4, 1) / 25.4).toBeCloseTo(1.46);
  expect(dayLimit(25.4, 5) / 25.4).toBeCloseTo(1);
  expect(dayLimit(55, 5)).toBe(55);
  // Never under the forecast's own amount: from 7.6 mm on none is said.
  for (let mm = 0; mm < 7.6; mm += 0.1) for (const c of [10, 25]) expect(hourLimit(mm, c, "mm")).toBeGreaterThanOrEqual(mm);
  for (const units of ["imperial", "metric"] as const) for (const mm of [7.6, 9.9]) expect(at3({ mm }, "en", units)).toMatch(/It may be heavy\. \| (54|12)°/);
  // A fifth of an inch is 5 mm, not 8, and half an inch 12.
  expect([at3({ mm: 3 }, "en", "metric"), at3({ mm: 5, c: 25 }, "en", "metric")].map((x) => /no more than (\d+ mm)/.exec(x)![1])).toEqual(["5 mm", "12 mm"]);
});

describe("beside the 15-minute figures", () => {
  /** The hour from 3 to 4 PM with these four amounts (mm). */
  const with15 = (mm: (number | null)[], s: Shape = {}, now = NOW, o: Partial<ReturnType<typeof say>> = {}) => {
    const f = { ...forecast({ pop: 60, ...s }), minutely15: { time: mm.map((_, k) => START + 15 * H + (k + 1) * 900), precip: mm } } as Forecast;
    return text(hourDetail(f, 15, { ...say(), now, ...o }));
  };
  it("says nothing of light rain, and no limit, where they have more", () => {
    for (const heavy of [[2.5, 2.5, 0, 0], [3, 3, 3, 0], [null, null, 2.5, 2.5]]) {
      expect(with15(heavy)).toMatch(/60% chance of rain from 3 to 4 PM\. \| It may be heavy\. \| 54°/);
      expect(with15(heavy, { c: 24 })).toMatch(/It may be heavy\. \| 75°/);
      expect(with15(heavy, { source: "ecmwf" })).toMatch(/It may be heavy\. \| 54°/);
    }
    // Three moderate ones: not light, and more than the limit; whether it's heavy nobody says.
    expect(with15([1.5, 1.5, 1.5, 0])).toMatch(/4 PM\. \| 54°/);
    // All light, but more in sum than an hour's limit.
    expect(with15([0.59, 0.59, 0.59, 0.59], { mm: 0 })).toContain("most likely light");
    expect(with15([0.2, 0.2, 0, 0])).toContain("If it rains, most likely light, usually no more than 0.1 in.");
  });
  it("doesn't say if for rain that falls now, nor little chance of it", () => {
    const now = (START + 15 * H + 300) * 1000;
    expect(with15([0.3, 0.3, 0, 0], {}, now)).toMatch(/^Now: Rain \| 60% chance .* \| Most likely light, usually no more than 0\.1 in\./);
    expect(with15([0.3, 0, 0, 0], { pop: 3 }, now)).not.toMatch(/chance/);
    expect(with15([0, 0, 0, 0], { pop: 3 }, now)).toContain("Little chance of rain.");
  });
  it("names what may be heavy when the hour's chance is small", () => {
    const now = (START + 15 * H + 1200) * 1000;
    for (const source of [undefined, "ecmwf"]) {
      const s = { pop: 9, mm: 0, code: 2, c: 27, source };
      expect(with15([0, 2.5, 2.5, 0], s)).toMatch(/^3 PM: Partly cloudy \| 9% chance of rain from 3 to 4 PM\. \| If it rains, it may be heavy\. \| 81°/);
      expect(with15([0, 2.5, 2.5, 0], { ...s, pop: 3 })).toContain("| Little chance of rain. | If it rains, it may be heavy. |");
      expect(with15([0, 2.5, 2.5, 0], s, now)).toMatch(/^Now: Partly cloudy \| Rain now\. \| It may be heavy\. \|/);
      expect(with15([0, 0, 2.5, 2.5], s, now)).toMatch(/9% chance .* \| If it rains, it may be heavy\./);
      expect(with15([0, 2.5, 2.5, 0], s, now, { warned: true })).not.toMatch(/heavy|Rain now|chance/);
    }
    expect(with15([0, 2.5, 2.5, 0], { pop: 9, mm: 0, code: 3, c: -5, cm: 0.1 })).toContain("9% chance of snow from 3 to 4 PM. | If it snows, it may be heavy.");
  });
  it("counts them in today's amount too", () => {
    const f = { ...forecast({ pop: 30, mm: 0 }), minutely15: { time: [1, 2, 3, 4].map((k) => START + 13 * H + k * 900), precip: [5, 5, 5, 5] } } as Forecast;
    expect(text(dayDetail(f, 0, say()))).toContain("If it rains, usually no more than 1.5 in.");
  });
});

describe("under a warning that leads the page", () => {
  const stern = { ...say(), warned: true, stern: true };
  it("a clear sky now and a small chance go unsaid", () => {
    const f = forecast({ pop: 1, mm: 0, code: 1 });
    expect(text(hourDetail(f, 12, stern))).toMatch(/^Now \| 54°/);
    expect(text(hourDetail(f, 15, stern))).toMatch(/^3 PM: Mostly clear \| 54°/);
    expect(text(dayDetail(f, 0, stern))).toMatch(/^Today \| High/);
    expect(text(dayDetail(f, 1, stern))).toMatch(/^Friday, December 25: Mostly clear \| High/);
    expect(text(hourDetail(forecast(), 15, stern))).toContain("87% chance of rain");
    // Not a word of a clear sky for any hour that begins before the warning ends, or up to an hour after the storm.
    for (const [lang, name, clear] of [["en", "Now", "Mostly clear"], ["es", "Ahora", "Mayormente despejado"]] as const) {
      const until = (START + 18.4 * H) * 1000;
      const near = { ...say(lang), warned: true, until };
      for (let i = 12; i < 24; i++) expect(hourDetail(f, i, near).title.includes(clear), `${lang} ${i}`).toBe(i > 18);
      expect(hourDetail(f, 12, near).title).toBe(name);
      expect(hourDetail(f, 15, near).lines.join()).not.toMatch(/chance|probabilidad/);
      expect(dayDetail(f, 0, near).title).not.toContain(clear);
      expect(dayDetail(f, 1, near).title).toContain(clear);
      // Rain in the forecast is said.
      expect(hourDetail(forecast(), 15, near).title).toMatch(/: (Rain|Lluvia)$/);
    }
    // One that doesn't lead: the sky's name stays, a small chance doesn't.
    expect(text(hourDetail(f, 12, { ...stern, stern: false }))).toMatch(/^Now: Mostly clear \| 54°/);
  });
});

it("no limit where it calms wrongly: ice, thunder, and warm days with little in the forecast", () => {
  const day = (s: Shape, i = 0) => text(dayDetail(forecast(s), i, say()));
  for (const code of [66, 95]) expect(at3({ code, c: 1 })).not.toMatch(/no more than|moderate/i);
  expect(at3({ c: 12 })).toMatch(/no more than/);
  expect(day({ c: 12 })).toMatch(/The forecast has about .* no more than/);
  expect(day({ c: 25 })).toMatch(/The forecast has about [\d.]+ in\. \| High/);
  for (const code of [66, 95]) expect(day({ code, c: 1 })).not.toMatch(/no more than|forecast has/i);
});

it("read aloud, a title that ends with \"3 a.m.\" has one full stop, in Spanish too", () => {
  expect(spoken({ title: "Lluvia hasta las 3 a.m.", lines: ["99% de probabilidad."] })).toBe("Lluvia hasta las 3 a.m. 99% de probabilidad.");
  expect(spoken({ title: "Rain until 3 AM", lines: ["99% chance.", "Down to 30°."] })).toBe("Rain until 3 AM. 99% chance. Down to 30°.");
});
