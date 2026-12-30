import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import "../i18n/all";
import { storedForecast } from "../stored-forecast";
import { earlyOf } from "./early-morning";
import { quietHeading } from "../weather/sentences";
import { UNIT_PRESETS } from "../weather/units";
import { translator } from "../i18n/core";
import { briefingText } from "./extras";
import { clockInZone } from "../us-hours";

const FIXTURE = "android/app/src/test/resources/early-morning.json";
const H = 3600;
const n = Array.from({ length: 24 * 4 }, (_, i) => i);
/** [WMO code, from, to, chance], by hours counted from midnight before the evening: 27 is 3 AM. */
type Span = [number, number, number, number | null];
interface Case { hour: number; spans: Span[]; lang?: "en" | "es"; clock?: "24"; warned?: true; elsewhere?: true; day?: string; metric?: true }
function forecast({ hour, spans, elsewhere, day = "2026-12-29" }: Case) {
  const off = elsewhere ? 3600 : clockInZone("America/Chicago", Date.parse(`${day}T18:00:00Z`)).off;
  const start = Date.parse(`${day}T00:00:00Z`) / 1000 - off;
  const now = start + hour * H;
  const of = n.map((i) => spans.find(([, from, to]) => i > from && i <= to));
  const days = [0, 1, 2, 3];
  const dayMost = days.map((d) => Math.max(2, ...of.filter((x, i) => x && i > d * 24 && i <= d * 24 + 24).map((x) => x![3] ?? 0)));
  const f = {
    utcOffsetSeconds: off, lat: elsewhere ? 52.5 : 41.9, lon: elsewhere ? 13.4 : -87.7, us: !elsewhere, mixed: !elsewhere, timezone: elsewhere ? "Europe/Berlin" : "America/Chicago", fetchedAt: now * 1000,
    current: { time: now, temp: -1, code: 3 },
    hourly: { time: n.map((i) => start + i * H), code: of.map((x) => x?.[0] ?? 3), precipProb: of.map((x) => (x ? x[3] : 2)), precip: of.map((x) => (x ? 1 : 0)), snowfall: of.map((x) => (x && x[0] > 70 && x[0] < 80 ? 0.7 : 0)), temp: n.map(() => -1), cloud: n.map(() => 100), isDay: n.map((i) => (i % 24 > 7 && i % 24 < 17 ? 1 : 0)) },
    daily: { time: days.map((d) => start + d * 24 * H), code: days.map((d) => Math.max(3, ...of.filter((x, i) => x && i > d * 24 && i <= d * 24 + 24).map((x) => x![0]))), tMax: days.map(() => 1), tMin: days.map(() => -2), precipProbMax: dayMost, precipSum: days.map(() => 0), gustMax: days.map(() => 5), uvMax: days.map(() => 1) },
  } as unknown as Forecast;
  return { f: withDayChances(f, null, now * 1000), now: now * 1000 };
}
const say = (c: Case) => {
  const { f, now } = forecast(c);
  return briefingText(f, { settings: {}, units: c.metric ? { temp: "C", wind: "kmh" } : { temp: "F", wind: "mph" }, lang: c.lang ?? "en", clock: c.clock } as never, now, c.warned).replace(/[\u202f\u00a0]/g, " ");
};
const ICE = 66;
/** The gravest first. */
const GRAVE: number[] = [ICE, 75, 95];

it("the night's dangers stand first, by the first sentence's limits, and nothing is promised beside them", () => {
  const rest = "Overcast. High 34°, low 28°.";
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 90]] })).toBe(`Freezing rain from 3 AM. ${rest}`);
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 90]], clock: "24" })).toBe(`Freezing rain from 03:00. ${rest}`);
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 90]], lang: "es" })).toMatch(/^Lluvia helada desde las 3 a\. ?m\. Nublado/);
  // Likely only together, and only possible.
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 45]] })).toMatch(/^\d\d% chance of freezing rain from 3 AM\. Overcast\. High 34°, low 28°\.$/);
  expect(say({ hour: 20, spans: [[ICE, 27, 28, 25]] })).toBe(`Freezing rain possible from 3 AM. ${rest}`);
  expect(say({ hour: 20, spans: [[ICE, 27, 28, 8]] })).toBe(`${rest} No rain or snow expected.`);
});
it("in the order of their hours, with what begins earlier than the gravest", () => {
  expect(say({ hour: 20, spans: [[75, 25, 32, 90], [ICE, 32, 33, 90]] })).toMatch(/^Heavy snow from 1 AM, freezing rain from 8 AM\. /);
  expect(say({ hour: 20, spans: [[63, 25, 32, 90], [ICE, 32, 33, 90]] })).toMatch(/^Freezing rain from 8 AM\. .* Rain from 1 AM\.$/);
  expect(say({ hour: 20, spans: [[73, 25, 29, 90]] })).toMatch(/^Overcast\. .* Snow from 1 AM\.$/);
});
it("from noon on the likely dangers, with their day before 6 PM; rain and snow from 5 PM", () => {
  expect(say({ hour: 13, spans: [[95, 25, 27, 90], [ICE, 30, 32, 90]] })).toMatch(/^Thunderstorms from 1 AM Wednesday, freezing rain from 6 AM\. /);
  expect(say({ hour: 13, spans: [[ICE, 30, 32, 90]], lang: "es" })).toMatch(/^Lluvia helada desde las 6 a\. ?m\. del miércoles\. /);
  expect(say({ hour: 13, spans: [[ICE, 27, 28, 25]] })).toMatch(/No rain or snow expected\.$/);
  expect(say({ hour: 13, spans: [[63, 27, 30, 90]] })).toMatch(/expected\.$/);
  expect(say({ hour: 17, spans: [[63, 27, 30, 90]] })).toMatch(/Rain from 3 AM Wednesday\.$/);
  expect(say({ hour: 7, spans: [[ICE, 27, 32, 90]] })).toMatch(/expected\.$/);
});
it("not again what today's own words name, nor what goes on since before midnight", () => {
  for (const spans of [[[ICE, 21, 29, 90]], [[ICE, 21, 23, 90], [ICE, 28, 31, 90]], [[75, 20, 30, 90]]] as Span[][]) expect(say({ hour: 20, spans }).match(/freezing rain|heavy/gi)!.length, JSON.stringify(spans)).toBeLessThanOrEqual(2);
  expect(say({ hour: 20, spans: [[ICE, 21, 29, 90]] })).not.toMatch(/from 12 AM/);
  // An hour that had thunder doesn't hide the ice.
  expect(say({ hour: 23, spans: [[95, 23, 24, 90], [ICE, 27, 31, 90]] })).toMatch(/^Freezing rain from 3 AM\. /);
});
it("by the place's clock in the night it's changed", () => {
  // November 1, 2026: 2 AM comes twice, and ice nine hours after midnight is at 8 AM. March 14, 2027: seven hours after it.
  const back = forecast({ hour: 20, spans: [[ICE, 33, 36, 90]], day: "2026-10-31" });
  expect(earlyOf(back.f, "2026-11-01")).toEqual([{ what: "freezing rain", hour: 8, p: 90, sure: true }]);
  const on = forecast({ hour: 20, spans: [[ICE, 31, 36, 90]], day: "2027-03-13" });
  expect(earlyOf(on.f, "2027-03-14")[0]).toMatchObject({ hour: 8, sure: true });
  expect(say({ hour: 20, spans: [[ICE, 33, 36, 90]], day: "2026-10-31" })).toMatch(/^Freezing rain from 8 AM\./);
});

it("in °C, and where chances are missing", () => {
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 90]], metric: true, elsewhere: true })).toBe("Freezing rain from 3 AM. Overcast. High 1°, low -2°.");
  expect(say({ hour: 20, spans: [[ICE, 27, 32, 90]], metric: true, lang: "es" })).toMatch(/^Lluvia helada desde las 3 a\. ?m\. Nublado\. Máxima de 1°, mínima de -2°\.$/);
  // An unknown chance counts as likely, whatever the others are.
  expect(say({ hour: 20, spans: [[ICE, 27, 28, null], [ICE, 28, 30, 15]] })).toMatch(/^Freezing rain from 3 AM\. /);
});
it("one spell once, however its hours go up and down, and no danger behind a chance of rain that doesn't name it", () => {
  const hours = (code: number, from: number, p: number[]): Span[] => p.map((x, i) => [code, from + i, from + i + 1, x]);
  expect(say({ hour: 20, spans: hours(ICE, 26, [49, 39, 47, 40, 40, 50]), elsewhere: true })).toMatch(/^Freezing rain from 7 AM\. (?!.*freezing)/i);
  expect(say({ hour: 20, spans: [...hours(63, 27, [25, 40, 60, 65]), [ICE, 31, 35, 85]] })).toMatch(/^Freezing rain from 7 AM\. .* Rain from 5 AM\.$/);
  expect(say({ hour: 14, spans: [...hours(73, 22, [35, 60]), [ICE, 24, 28, 90]] })).toMatch(/^Freezing rain from 12 AM/);
});

/** Odd evenings, the same for the page and for Android (EarlyMorningTest). `WRITE=1` writes them anew. */
function* odd(count: number): Generator<Case> {
  for (let seed = 1; seed <= count; seed++) {
    let x = seed * 2654435761;
    const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
    const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
    const hour = pick([9, 12, 15, 17, 18, 20, 22, 23]);
    const spans: Span[] = [];
    for (let from = 20 + Math.floor(rnd() * 9); from < 34 && spans.length < 4; ) {
      const to = from + 1 + Math.floor(rnd() * 5);
      spans.push([pick([ICE, 63, 73, 75, 95]), from, to, pick([12, 25, 40, 55, 90])]);
      from = to + pick([0, 0, 1, 3]);
    }
    yield { hour, spans, ...(rnd() < 0.4 && { lang: "es" as const }), ...(rnd() < 0.3 && { clock: "24" as const }), ...(rnd() < 0.15 && { warned: true as const }), ...(rnd() < 0.3 && { elsewhere: true as const }) };
  }
}
const asStored = (c: Case) => {
  const { f, now } = forecast(c);
  return { now, lang: c.lang ?? "en", h24: c.clock === "24", warned: !!c.warned, stored: storedForecast(f, f, now), is: say(c) };
};
it("Android says the same of the same evenings", async () => {
  // Today's hours and two days are all that Android reads of it here.
  const cases = [...odd(Number(process.env.CASES ?? 60))].map((c) => [c, asStored(c)] as const).map(([{ hour }, { stored, ...c }]) => ({ ...c, stored: { ...stored, days: stored.days.slice(0, 2), hours: stored.hours.slice(0, 24 - hour) } }));
  if (process.env.WRITE) writeFileSync(process.env.WRITE === "1" ? FIXTURE : process.env.WRITE, `[\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
  else expect(cases).toEqual(((await import("../../../android/app/src/test/resources/early-morning.json")) as unknown as { default: unknown[] }).default);
});
it("asks four questions of every sentence", () => {
  const wrong: string[] = [];
  let named = 0;
  for (const c of odd(Number(process.env.SEEDS ?? 2000))) {
    const text = say({ ...c, lang: "en", clock: undefined });
    const say2 = (what: string) => wrong.push(`${what}: ${JSON.stringify(c)}\n   ${text}`);
    const codes: Record<string, number[]> = { "freezing rain": [ICE], "heavy snow": [75], thunderstorms: [95], "rain or snow": [63, 73], snow: [73], rain: [63] };
    const has = (h: number, k: string) => c.spans.some(([code, from, to, p]) => h >= from && h < to && (p ?? 100) >= 50 && codes[k]!.includes(code));
    const items = [...text.matchAll(/(\d+% chance of )?(freezing rain|heavy snow|thunderstorms|rain or snow|snow|rain)( possible)? from (\d+) AM(?! ?[a-z])/gi)].filter((m) => !/Overcast|then/.test(m[0]));
    const night = items.filter((m) => Number(m[4]) % 12 < 9);
    const kinds = night.map((m) => m[2]!.toLowerCase());
    if (new Set(kinds).size < kinds.length) say2("twice");
    for (const [, chance, k, possible, h] of night) {
      named++;
      const [kind, at] = [k!.toLowerCase(), 24 + (Number(h) % 12)];
      if (!chance && !possible && !has(at, kind)) say2(`${kind} at ${h} isn't likely`);
      if (!chance && !possible && has(at - 1, kind)) say2(`${kind} falls before ${h}`);
    }
    if (night.length && /expected/.test(text)) say2("nothing expected");
  }
  expect(named).toBeGreaterThan(500);
  expect(wrong.length, wrong.slice(0, 25).join("\n")).toBe(0);
});

it("names the same dangers as the page's first sentence at the same minute", () => {
  const wrong: string[] = [];
  let named = 0;
  for (const c of odd(Number(process.env.SEEDS ?? 2000))) {
    if (c.hour < 12 || c.warned) continue;
    for (const lang of ["en", "es"] as const) {
      const { f, now } = forecast(c);
      const page = quietHeading(f, { t: translator(lang), units: lang === "es" ? UNIT_PRESETS.metric : UNIT_PRESETS.imperial, now })!.toLowerCase();
      const own = say({ ...c, lang, clock: undefined }).toLowerCase();
      for (const [word, code] of lang === "es" ? ([["lluvia helada", ICE], ["nieve fuerte", 75], ["tormentas? eléctrica", 95]] as const) : ([["freezing rain", ICE], ["heavy snow", 75], ["thunderstorm", 95]] as const)) {
        // Of today the briefing has the day's own words, which aren't the sentence's.
        if (c.spans.some((x) => x[0] === code && x[1] < 24 && x[2] > c.hour)) continue;
        const [a, b] = [page, own].map((x) => new RegExp(word).test(x));
        if (a || b) named++;
        // The briefing has room for a second danger where the sentence has it for the gravest alone, and names thunder under 20% that "70% chance of snow tonight" leaves out.
        const more = b && (GRAVE.slice(0, GRAVE.indexOf(code)).some((x) => page.includes(x === ICE ? (lang === "es" ? "lluvia helada" : "freezing rain") : lang === "es" ? "nieve fuerte" : "heavy snow")) || (code === 95 && c.spans.every((x) => x[0] !== 95 || (x[3] ?? 100) < 20 || x[1] >= 30 || x[2] <= c.hour) && /^[^,]*% (chance|de prob).* (tonight|esta noche)/.test(page)) || /little chance|poca prob/.test(page));
        // One long rain is told past 9 AM on the page, with its day.
        const later = a && !c.spans.some((x) => x[0] === code && x[1] < 33 && x[2] > 24 && (code !== 75 || (x[3] ?? 100) >= 50));
        if (a !== b && !more && !later) wrong.push(`${word} only ${a ? "on the page" : "in the briefing"}: ${JSON.stringify(c)}\n   ${page}\n   ${own}`);
      }
    }
  }
  expect(named).toBeGreaterThan(500);
  expect(wrong.length, wrong.slice(0, 30).join("\n")).toBe(0);
});
