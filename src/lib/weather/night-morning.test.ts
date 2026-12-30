import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import { translator } from "../i18n/core";
import "../i18n/all";
import { iceAhead, nextRain, quietHeading, thunderIn } from "./sentences";
import { UNIT_PRESETS } from "./units";

const H = 3600;
const n = Array.from({ length: 24 * 8 }, (_, i) => i);
const PLACES = {
  mix: { lat: 41.9, lon: -87.7, us: true, mixed: true, timezone: "America/Chicago", utcOffsetSeconds: -21_600 },
  nws: { lat: 41.9, lon: -87.7, us: true, source: "nws", timezone: "America/Chicago", utcOffsetSeconds: -21_600 },
  Canada: { lat: 45.4, lon: -75.7, us: false, timezone: "America/Toronto", utcOffsetSeconds: -18_000 },
  Berlin: { lat: 52.5, lon: 13.4, us: false, timezone: "Europe/Berlin", utcOffsetSeconds: 3600 },
} as const;
interface Falls { code: number; from: number; to: number; p?: number }
/** `falls`: by hours counted from midnight before the evening (30 is 6 AM); `at`: now, in the same way. `day`: that midnight, UTC. */
function page(at: number, falls: Falls[], { place = "mix", quarters = true, temp = -0.5, day = "2026-12-29" }: { place?: keyof typeof PLACES; quarters?: boolean; temp?: number; day?: string } = {}) {
  const z = PLACES[place];
  const start = Date.parse(`${day}T00:00:00Z`) / 1000 - z.utcOffsetSeconds;
  const now = start + at * H;
  const of = n.map((i) => falls.find((x) => i > x.from && i <= x.to));
  const mm = of.map((x) => (x && (x.p ?? 90) >= 20 ? 1.5 : 0));
  const all = (v: number) => n.map(() => v);
  const days = (v: number) => Array.from({ length: 8 }, () => v);
  const f = {
    ...z, elevation: 180, fetchedAt: now * 1000,
    current: { time: now, temp, feelsLike: temp - 3, rh: 90, code: 3, precip: 0, cloud: 100, isDay: 0, windSpeed: 3, windDir: 180, windGust: 5 },
    hourly: { time: n.map((i) => start + i * H), temp: all(temp), feelsLike: all(temp), dewPoint: all(temp - 1), rh: all(90), code: of.map((x) => (x && (x.p ?? 90) >= 20 ? x.code : 3)), precip: mm, precipProb: of.map((x) => (x ? (x.p ?? 90) : 2)), snowfall: of.map((x, i) => (x && [73, 75].includes(x.code) ? mm[i]! * 0.7 : 0)), cloud: all(100), isDay: n.map((i) => (i % 24 > 7 && i % 24 < 17 ? 1 : 0)), wind10: all(3), gust10: all(5), dir10: all(180) },
    daily: { time: Array.from({ length: 8 }, (_, d) => start + d * 24 * H), code: days(3), tMax: days(temp + 1), tMin: days(temp - 1), precipSum: days(0), precipProbMax: [0, 1, 2, 3, 4, 5, 6, 7].map((d) => Math.max(2, ...of.filter((x, i) => x && i > d * 24 && i <= d * 24 + 24).map((x) => x!.p ?? 90))), windMax: days(3), gustMax: days(5), uvMax: days(1), sunrise: [], sunset: [] },
    minutely15: quarters ? { time: n.slice(0, 16).map((i) => (Math.floor(now / 900) + 1 + i) * 900), precip: n.slice(0, 16).map((i) => mm[Math.ceil(((Math.floor(now / 900) + 1 + i) * 900 - start) / H)]! / 4) } : null,
  } as unknown as Forecast;
  const g = withDayChances(f, null, now * 1000);
  const say = (lang: "en" | "es", metric = lang === "es") => ({ t: translator(lang), units: metric ? UNIT_PRESETS.metric : UNIT_PRESETS.imperial, now: now * 1000 });
  const plain = (x: string | null | undefined) => x?.replace(/\s/g, " ") ?? null;
  return { f: g, now: now * 1000, say, head: (lang: "en" | "es" = "en") => plain(quietHeading(g, say(lang))), line: (lang: "en" | "es" = "en") => plain(nextRain(g, say(lang))?.line), ice: (lang: "en" | "es" = "en") => plain(iceAhead(g, say(lang))) };
}
const ICE = 66;

describe("the evening's sentence names the early morning", () => {
  it("freezing rain from 6 AM on, with its hour, wherever and with or without 15-minute amounts", () => {
    for (const place of ["mix", "nws", "Canada", "Berlin"] as const)
      for (const quarters of [true, false])
        for (const at of [18.2, 20, 22, 23.5, 25, 27.5]) {
          const p = page(at, [{ code: ICE, from: 30, to: 35 }], { place, quarters });
          expect(p.head(), `${place} ${at}`).toMatch(/^(\d+% chance of f|F)reezing rain from about 6 AM( \S+)?\./);
          expect(p.head("es")).toMatch(/^(\d+% de probabilidad de l|L)luvia helada desde cerca de las 6/);
          expect(`${p.head()} ${p.line()}`).not.toMatch(/dry|no rain|tomorrow/i);
        }
    // 7 and 8 AM, snow, thunder and rain; what begins at 9 is the day's own.
    for (const [code, what, temp] of [[63, "rain", 6], [73, "snow", -3], [95, "thunderstorms", 18]] as const) expect(page(22, [{ code, from: 32, to: 36 }], { temp }).head()).toMatch(new RegExp(`^\\d+% chance of ${what} from about 8 AM`));
    expect(page(22, [{ code: ICE, from: 33, to: 36 }]).head()).toMatch(/^Dry and cloudy tonight\./);
  });
  it("a small chance after 6 isn't told, but nor is the night dry without an end; hours that are likely only together have their chance", () => {
    expect(page(22, [{ code: ICE, from: 31, to: 33, p: 12 }]).head()).toMatch(/^Dry until at least 6 AM CST\./);
    expect(page(22, [{ code: 63, from: 31, to: 33, p: 12 }], { temp: 6 }).head("es")).toMatch(/^Seco al menos hasta las 6 a\. ?m\. CST\. ?|^Seco al menos hasta las 6/);
    expect(page(22, [{ code: ICE, from: 30, to: 34, p: 45 }]).head()).toMatch(/^[5-9]\d% chance of freezing rain from about 6 AM/);
  });
  it("names a danger that's only possible as that, and ice that goes on past 6 only once", () => {
    expect(page(22, [{ code: ICE, from: 30, to: 32, p: 25 }]).head()).toMatch(/^Dry until at least 6 AM CST, freezing rain possible from 6 AM CST\./);
    expect(page(22, [{ code: ICE, from: 30, to: 32, p: 25 }]).head("es")).toMatch(/^Seco al menos hasta las 6 .*, lluvia helada posible desde las 6|^Seco al menos hasta las 6 .*posible/);
    for (const p of [25, 45, 90]) for (const at of [18.2, 23.5]) expect(page(at, [{ code: ICE, from: 27, to: 33, p }]).head()!.match(/freezing rain/gi), `${p}`).toHaveLength(1);
    expect(page(18.2, [{ code: ICE, from: 20, to: 21, p: 20 }, { code: ICE, from: 31, to: 34 }]).head()).toMatch(/freezing rain from 7 AM CST\./);
  });
  it("stands behind what the night has itself", () => {
    // Rain up to 10 PM, and ice in the morning.
    expect(page(20, [{ code: 63, from: 20, to: 22 }, { code: ICE, from: 31, to: 34 }], { temp: 1 }).head()).toMatch(/, freezing rain from 7 AM CST\./);
    // One long rain isn't told twice.
    expect(page(20, [{ code: 63, from: 26, to: 34 }], { temp: 6 }).head()).toMatch(/^\d+% chance of rain from about 2 AM CST\.(?!.*from.*from)/);
  });
  it("tells the risk of thunder in the early morning when it names it", () => {
    const p = page(22, [{ code: 95, from: 31, to: 34 }], { temp: 18 });
    expect(thunderIn(p.head(), p.f, p.say("en"))).toBe(p.now + 9 * H * 1000);
  });
  it("the hour is the clock's when that changes in the night", () => {
    // November 1, 2026: 2 AM comes twice in Chicago, so 6 AM is an hour later than counted.
    const back = page(22 - 1, [{ code: ICE, from: 31 - 1, to: 35 }], { day: "2026-10-31" });
    expect(back.head()).toMatch(/from about \d AM C[DS]T\./);
    for (const day of ["2026-10-31", "2027-03-13"]) {
      for (const from of [29, 30, 31, 32]) {
        const p = page(21, [{ code: ICE, from, to: 36 }], { day });
        const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric" }).format(p.now + (from - 21) * H * 1000).replace(/\s/g, " ");
        if (Number.parseInt(clock) < 9) expect(p.head(), `${day} ${from}`).toContain(`from about ${clock}`);
        else expect(p.head(), `${day} ${from}`).toMatch(/^Dry/);
      }
    }
  });
});

describe("the afternoon's sentence names only the dangers of the night", () => {
  it("freezing rain, heavy snow and thunderstorms before 9 AM at 50% or more, behind the day's own words", () => {
    expect(page(17.5, [{ code: ICE, from: 25, to: 30 }]).head()).toMatch(/^Dry for the rest of the day, freezing rain from 1 AM CST Wednesday\./);
    expect(page(17.5, [{ code: ICE, from: 25, to: 30 }]).head("es")).toMatch(/, lluvia helada desde la 1 .*del miércoles\./);
    expect(page(13, [{ code: 75, from: 30, to: 34 }], { temp: -3 }).head()).toMatch(/, heavy snow from 6 AM CST Wednesday\./);
    expect(page(13, [{ code: 95, from: 26, to: 28 }], { temp: 18 }).head()).toMatch(/, thunderstorms from 2 AM CST Wednesday\./);
    // The gravest first, whatever comes sooner.
    expect(page(17, [{ code: 95, from: 25, to: 26 }, { code: ICE, from: 30, to: 33 }]).head()).toMatch(/, freezing rain from 6 AM CST Wednesday, thunderstorms from 1 AM CST Wednesday\./);
  });
  it("not plain rain or light snow, not a small chance, not after 9 AM, and not yet in the morning", () => {
    for (const [at, falls, temp] of [[17.5, { code: 63, from: 25, to: 30 }, 6], [17.5, { code: 73, from: 25, to: 30 }, -3], [17.5, { code: ICE, from: 25, to: 27, p: 20 }, -0.5], [17.5, { code: ICE, from: 33, to: 36 }, -0.5], [9, { code: ICE, from: 25, to: 30 }, -0.5]] as const) expect(page(at, [falls], { temp }).head(), JSON.stringify(falls)).not.toMatch(/ from /);
  });
});

describe("the line about the next rain, and the one under a storm that leads", () => {
  it("has the heading's hour after midnight, not \"tomorrow\"", () => {
    const p = page(23.5, [{ code: ICE, from: 25, to: 30 }]);
    expect([p.head(), p.line()]).toEqual([expect.stringMatching(/^Freezing rain from about 1 AM CST\./), "Next freezing rain about 1 AM CST"]);
    expect(p.line("es")).toMatch(/^Pronóstico de lluvia helada cerca de la 1/);
    expect(page(20, [{ code: ICE, from: 30, to: 34 }]).line()).toBe("Next freezing rain about 6 AM CST");
    // Where the heading has only a chance, the line has no hour either.
    const unsure = page(20, [{ code: 63, from: 23, to: 33, p: 30 }], { temp: 6 });
    if (!/about/.test(unsure.head()!)) expect(unsure.line()).not.toMatch(/about/);
    // In the afternoon the night's rain is tomorrow's.
    expect(page(15, [{ code: 63, from: 26, to: 30 }], { temp: 6 }).line()).toMatch(/^No rain .*tomorrow/);
  });
  it("names the ice to come up to 9 AM, likely ice only", () => {
    expect(page(20, [{ code: ICE, from: 27, to: 30 }]).ice()).toBe("Freezing rain from 3 AM CST.");
    expect(page(20, [{ code: ICE, from: 31, to: 34 }]).ice("es")).toMatch(/^Lluvia helada desde las 7/);
    for (const falls of [{ code: ICE, from: 34, to: 36 }, { code: ICE, from: 27, to: 28, p: 20 }, { code: 63, from: 27, to: 30 }]) expect(page(20, [falls]).ice()).toBeNull();
  });
});
