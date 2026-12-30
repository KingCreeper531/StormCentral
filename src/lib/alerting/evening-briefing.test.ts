import { writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { setTimePrefs } from "../clock";
import { withDayChances } from "../day-chance";
import "../i18n/all";
import { translator } from "../i18n/core";
import { storedForecast } from "../stored-forecast";
import { hourSentence } from "../weather/hour-sentence";
import { quietHeading } from "../weather/sentences";
import { UNIT_PRESETS } from "../weather/units";
import { briefingText } from "./extras";

const FIXTURE = "android/app/src/test/resources/evening-briefing.json";
const H = 3600;
const n = Array.from({ length: 24 * 4 }, (_, i) => i);
/** [WMO code, from, to, chance], by hours counted from midnight before the evening: 27 is 3 AM. */
type Span = [number, number, number, number];
interface Case { hour: number; spans: Span[]; lang?: "en" | "es"; clock?: "24"; warned?: true; elsewhere?: true; metric?: true }
function forecast({ hour, spans, elsewhere }: Case) {
  const off = elsewhere ? 3600 : -21_600;
  const start = Date.parse("2026-12-29T00:00:00Z") / 1000 - off;
  const now = start + hour * H + 420;
  const of = n.map((i) => spans.find(([, from, to]) => i > from && i <= to));
  const days = [0, 1, 2, 3];
  const inDay = (d: number) => of.filter((x, i) => x && i > d * 24 && i <= d * 24 + 24) as Span[];
  const f = {
    utcOffsetSeconds: off, lat: elsewhere ? 52.5 : 41.9, lon: elsewhere ? 13.4 : -87.7, us: !elsewhere, mixed: !elsewhere, timezone: elsewhere ? "Europe/Berlin" : "America/Chicago", fetchedAt: now * 1000,
    current: { time: now, temp: -1, code: 3 },
    hourly: { time: n.map((i) => start + i * H), code: of.map((x) => x?.[0] ?? 3), precipProb: of.map((x) => (x ? x[3] : 2)), precip: of.map((x) => (x ? 1 : 0)), snowfall: of.map((x) => (x && x[0] > 70 && x[0] < 80 ? 0.7 : 0)), temp: n.map(() => -1), cloud: n.map(() => 100), isDay: n.map((i) => +(i % 24 > 7 && i % 24 < 17)) },
    daily: { time: days.map((d) => start + d * 24 * H), code: days.map((d) => Math.max(3, ...inDay(d).map((x) => x[0]))), tMax: days.map(() => 1), tMin: days.map(() => -2), precipProbMax: days.map((d) => Math.max(2, ...inDay(d).map((x) => x[3]))), precipSum: days.map(() => 0), gustMax: days.map(() => 5), uvMax: days.map(() => 1) },
  } as unknown as Forecast;
  return { f: withDayChances(f, null, now * 1000), now: now * 1000 };
}
const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, " ").replace(/ (?:CST|GMT\+1)/g, "").replace(/m\.\./g, "m.");
const say = (c: Case) => {
  const { f, now } = forecast(c);
  setTimePrefs({ clock: c.clock ?? "auto" });
  return plain(briefingText(f, { settings: {}, units: c.metric ? { temp: "C", wind: "kmh" } : { temp: "F", wind: "mph" }, lang: c.lang ?? "en", clock: c.clock } as never, now, c.warned));
};
afterEach(() => setTimePrefs({ clock: "auto" }));
const hours = (code: number, from: number, p: number[]): Span[] => p.map((x, i) => [code, from + i, from + i + 1, x]);
const ICE = 66;

it("from noon on the page's own first sentence stands first, and what else a briefing has behind it", () => {
  expect(say({ hour: 20, spans: [[ICE, 30, 34, 90]] })).toBe("Dry and cloudy tonight, freezing rain from 6 AM. High 34°, low 28°.");
  expect(say({ hour: 20, spans: [[ICE, 30, 34, 90]], clock: "24" })).toBe("Dry and cloudy tonight, freezing rain from 06:00. High 34°, low 28°.");
  expect(say({ hour: 20, spans: [[ICE, 30, 34, 90]], lang: "es", metric: true })).toBe("Seco y nublado esta noche, lluvia helada desde las 6 a.m. Máxima de 1°, mínima de -2°.");
  expect(say({ hour: 13, spans: [[ICE, 27, 32, 90]] })).toMatch(/^Dry and cloudy for the rest of the day, freezing rain from 3 AM Wednesday\. High/);
  // In the morning the day's own words, as ever.
  expect(say({ hour: 7, spans: [[ICE, 27, 32, 90]] })).toBe("Overcast. High 34°, low 28°. No rain or snow expected.");
});
it("what a second set of rules got wrong", () => {
  // A small chance before midnight and a likely danger after it.
  expect(say({ hour: 20, spans: hours(ICE, 23, [15, 30, 45, 75, 75, 75]) })).toMatch(/9\d% chance of freezing rain|freezing rain from 2 AM/i);
  // Likely together, in no hour by itself.
  for (const code of [73, 75]) expect(say({ hour: 20, spans: [[code, 26, 32, 45]] })).toMatch(/^\d\d% chance of snow tonight\. High [^.]*\.$/);
  // Ice, rain, and ice again.
  expect(say({ hour: 21, spans: [[ICE, 21, 24, 90], [63, 26, 29, 90], [ICE, 30, 33, 90]] })).toMatch(/^Freezing rain now.*again from 6 AM/);
  // It has snowed all evening, heavily for a while.
  expect(say({ hour: 20, spans: [[73, 19, 22, 90], [75, 22, 25, 90], [73, 25, 32, 90]] })).not.toMatch(/snow from 1 AM/i);
  // Rain that turns to snow in the night.
  expect(say({ hour: 20, spans: [[63, 19, 26, 90], [73, 26, 32, 90]] })).toMatch(/^Rain now, snow from 2 AM\./);
});
it("a warning keeps it from promising dry weather, not from naming a danger", () => {
  expect(say({ hour: 20, spans: [], warned: true })).toBe("High 34°, low 28°.");
  expect(say({ hour: 20, spans: [[ICE, 30, 34, 90]], warned: true })).toBe("Freezing rain from 6 AM. High 34°, low 28°.");
});
it("hail and heavy freezing rain, which the page's sentence has no word for", () => {
  expect(say({ hour: 14, spans: [[96, 18, 20, 70]] })).toMatch(/thunderstorms from about 6 PM\. Hail from 6 PM\. High/);
  expect(say({ hour: 14, spans: [[95, 13, 16, 90], [96, 28, 30, 30]] })).toMatch(/^Thunderstorms now.* Hail possible from 4 AM Wednesday\. High/);
  expect(say({ hour: 14, spans: [[96, 13, 16, 76]] })).toMatch(/^Thunderstorms now, over by 4 PM\. With hail\. High/);
  expect(say({ hour: 20, spans: [[67, 18, 21, 95]] })).toBe("Heavy freezing rain now, over by 9 PM. High 34°, low 28°.");
  expect(say({ hour: 14, spans: [[67, 28, 30, 70]], lang: "es" })).toMatch(/Lluvia helada fuerte desde las 4 a\.m\. del miércoles\. Máxima/);
});

it("freezing drizzle and heavy snow that fall in this hour: named once, and nothing \"possible\" of them behind", () => {
  expect(say({ hour: 20, spans: [[56, 18, 23, 90]] })).toBe("Freezing drizzle now, over by 11 PM. High 34°, low 28°.");
  expect(say({ hour: 20, spans: [[56, 18, 23, 90], [ICE, 31, 35, 90]] })).toBe("Freezing drizzle now, over by 11 PM, freezing rain again from 7 AM. High 34°, low 28°.");
  expect(say({ hour: 20, spans: [[56, 18, 23, 90]], lang: "es" })).not.toMatch(/osible|lluvia helada/i);
  expect(say({ hour: 20, spans: [[57, 18, 23, 90]] })).not.toMatch(/possible/);
  expect(say({ hour: 20, spans: [[75, 18, 23, 90]] })).toBe("Heavy snow now, over by 11 PM. High 34°, low 28°.");
  // Of today what the sentence leaves out is still behind it.
  expect(say({ hour: 14, spans: [[75, 18, 21, 25], [63, 21, 23, 60]] })).toMatch(/Heavy snow possible from 6 PM\. High/);
  for (const c of odd(Number(process.env.SEEDS ?? 1000))) {
    if (c.hour < 12) continue;
    // Drizzle in place of the rain that freezes, in every other one.
    const text = say({ ...c, lang: "en", spans: c.spans.map(([code, ...x], i) => [i % 2 && code === ICE ? 56 : i % 2 && code === 67 ? 57 : code, ...x]) });
    const [, tail = ""] = /\. ((?:(?:Heavy |F|f)reezing rain|Heavy snow|heavy snow|Thunderstorms|thunderstorms)[^.]* possible)\. (?:High|Gusts|UV)/.exec(text) ?? [];
    const front = text.slice(0, text.length - (tail ? text.length - text.lastIndexOf(tail) : 0));
    for (const kind of ["freezing (?:rain|drizzle)", "heavy snow", "thunderstorms"]) {
      const own = tail.toLowerCase().split(", ").find((x) => new RegExp(`^(?:heavy )?${kind}`).test(x));
      if (own && !/heavy freezing|hail/.test(own)) expect(front.toLowerCase(), `${JSON.stringify(c)}: ${text}`).not.toMatch(new RegExp(kind));
    }
  }
});

/** Odd days, the same for the page and for Android (EveningBriefingTest). `WRITE=1` writes them anew. */
function* odd(count: number): Generator<Case> {
  for (let seed = 1; seed <= count; seed++) {
    let x = seed * 2654435761;
    const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
    const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
    const hour = pick([9, 12, 15, 17, 18, 20, 22, 23]);
    const spans: Span[] = [];
    for (let from = hour - 1 + Math.floor(rnd() * 12); from < 34 && spans.length < 4; ) {
      const to = from + 1 + Math.floor(rnd() * 5);
      spans.push([pick([ICE, 67, 63, 73, 75, 95, 96]), from, to, pick([12, 25, 40, 55, 90])]);
      from = to + pick([0, 0, 1, 3]);
    }
    yield { hour, spans, ...(rnd() < 0.4 && { lang: "es" as const }), ...(rnd() < 0.3 && { clock: "24" as const }), ...(rnd() < 0.15 && { warned: true as const }), ...(rnd() < 0.3 && { elsewhere: true as const }) };
  }
}
it("Android says the same of the same days", async () => {
  const cases = [...odd(Number(process.env.CASES ?? 60))].map((c) => {
    const { f, now } = forecast(c);
    const is = say(c);
    // The app writes "3 PM" where it's set to follow the phone, which may show 24 hours.
    setTimePrefs({ clock: "auto" });
    const s = storedForecast(f, f, now, c.lang ?? "en");
    const today = s.hours.slice(0, 24 - c.hour).map((h, i) => ({ ...h, ...(i && { say: undefined, wary: undefined }), ...(!i && h.say != null && { say: plain(h.say) }), ...(!i && h.wary != null && { wary: plain(h.wary) }) }));
    return JSON.parse(JSON.stringify({ now, lang: c.lang ?? "en", h24: c.clock === "24", warned: !!c.warned, stored: { ...s, days: s.days.slice(0, 1), hours: today }, is })) as unknown;
  });
  if (process.env.WRITE) writeFileSync(process.env.WRITE === "1" ? FIXTURE : process.env.WRITE, `[\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
  else expect(cases).toEqual(((await import("../../../android/app/src/test/resources/evening-briefing.json")) as unknown as { default: unknown[] }).default);
});
it("is the headline, wherever the page has no more than the forecast to go by", () => {
  let same = 0;
  for (const c of odd(Number(process.env.SEEDS ?? 1000))) {
    if (c.hour < 12) continue;
    const { f, now } = forecast(c);
    const i = f.hourly.time.findLastIndex((x) => x * 1000 <= now);
    const lang = c.lang ?? "en";
    const at = f.hourly.time[i]! * 1000;
    const page = quietHeading({ ...f, current: { ...f.current, time: at / 1000, code: f.hourly.code[i + 1] ?? null } }, { t: translator(lang), units: UNIT_PRESETS.imperial, now: at, noTemp: true, noDry: !!c.warned });
    expect(hourSentence(f, i, lang, !!c.warned)?.startsWith(page ?? ""), JSON.stringify(c)).toBe(true);
    same++;
  }
  expect(same).toBeGreaterThan(500);
});
