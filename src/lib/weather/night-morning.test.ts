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

const reported = (p: ReturnType<typeof page>, what: string) => {
  p.f.current.reported = { what, say: () => `${what} at Kansas City airport, 16 mi away, 25 min ago.`, named: p.now + 1, grave: what === "Freezing rain" } as unknown as typeof p.f.current.reported;
  return p;
};
const each = (code: number, from: number, chances: number[]): Falls[] => chances.map((p, i) => ({ code, from: from + i, to: from + i + 1, p }));

describe("the heading adds what begins before 9 AM to its own words", () => {
  it("behind a dry night the first thing likely to fall, wherever and with or without 15-minute amounts", () => {
    for (const place of ["mix", "nws", "Canada", "Berlin"] as const)
      for (const quarters of [true, false])
        for (const at of [18.2, 20, 22, 23.5, 25, 27.5]) {
          const p = page(at, [{ code: ICE, from: 30, to: 35 }], { place, quarters });
          expect(p.head(), `${place} ${at}`).toMatch(/^Dry and cloudy tonight, freezing rain from 6 AM( \S+)?\./);
          expect(p.head("es")).toMatch(/, lluvia helada desde las 6/);
        }
    for (const [code, what, temp] of [[63, "rain", 6], [73, "snow", -3], [75, "heavy snow", -3], [95, "thunderstorms", 18]] as const) expect(page(22, [{ code, from: 32, to: 36 }], { temp }).head()).toMatch(new RegExp(`^Dry and cloudy tonight, ${what} from 8 AM CST\\.`));
    expect(page(22, [{ code: 73, from: 30, to: 31 }, { code: ICE, from: 32, to: 34 }]).head()).toMatch(/^Dry and cloudy tonight, snow from 6 AM CST, freezing rain from 8 AM CST\./);
  });
  it("nothing from 9 AM on, nothing that isn't likely, nothing in the morning, and by day the dangers alone", () => {
    for (const [at, falls, temp] of [[22, { code: ICE, from: 33, to: 36 }, -0.5], [22, { code: ICE, from: 30, to: 34, p: 45 }, -0.5], [9, { code: ICE, from: 25, to: 30 }, -0.5], [17.5, { code: 63, from: 25, to: 30 }, 6], [17.5, { code: 73, from: 25, to: 30 }, -3]] as const) expect(page(at, [falls], { temp }).head(), JSON.stringify(falls)).not.toMatch(/ from /);
    expect(page(17.5, [{ code: ICE, from: 25, to: 30 }]).head()).toMatch(/^Dry for the rest of the day, freezing rain from 1 AM CST Wednesday\./);
    expect(page(17.5, [{ code: ICE, from: 25, to: 30 }]).head("es")).toMatch(/, lluvia helada desde la 1 .*del miércoles\./);
  });
  it("by day the likely rain before a danger that's added, but no rain alone or after it", () => {
    const rain = { code: 63, from: 29, to: 32 };
    expect(page(14, [rain, { code: 95, from: 32, to: 34, p: 80 }], { temp: 18 }).head()).toMatch(/^Dry [^,]*for the rest of the day, rain from 5 AM CST Wednesday, thunderstorms from 8 AM CST\./);
    expect(page(14, [rain], { temp: 6 }).head()).not.toMatch(/rain/);
    expect(page(14, [{ code: 95, from: 27, to: 29 }, rain], { temp: 18 }).head()).not.toMatch(/ rain/);
  });
  it("in the order of their hours, the day once", () => {
    expect(page(17, [{ code: 95, from: 25, to: 26 }, { code: ICE, from: 30, to: 33 }]).head()).toMatch(/, thunderstorms from 1 AM CST Wednesday, freezing rain from 6 AM CST\./);
    // Midnight is today's end: the day stands with the next.
    expect(page(17, [{ code: 75, from: 24, to: 26 }, { code: ICE, from: 30, to: 33 }]).head()).toMatch(/, heavy snow from midnight CST, freezing rain from 6 AM CST Wednesday\./);
  });
  it("a danger behind a chance of rain or snow, which doesn't say it", () => {
    const rain = [...each(63, 27, [25, 40, 60, 65]), { code: ICE, from: 31, to: 35, p: 85 }];
    for (const at of [18.1, 20, 23.5, 25]) expect(page(at, rain).head(), `${at}`).toMatch(/freezing rain from 7 AM CST/i);
    expect(page(17.9, rain).head()).toMatch(/rain from 5 AM CST Wednesday, freezing rain from 7 AM CST/i);
    expect(page(14, [...each(73, 22, [35, 60]), { code: ICE, from: 24, to: 28 }]).head()).toMatch(/freezing rain from midnight CST/i);
  });
  it("no danger twice: not one it has in any form, in one spell however small the chance between", () => {
    for (const [at, falls, place] of [
      [14, [{ code: 75, from: 18, to: 24 }, { code: ICE, from: 24, to: 29 }], "mix"],
      [20, each(ICE, 26, [49, 39, 47, 40, 40, 50, 60]), "Berlin"],
      [20, each(ICE, 29, [45, 55, 60]), "mix"],
      [20, [...each(ICE, 19, [90, 90, 90]), ...each(ICE, 22, [30, 30, 30, 30, 30, 30, 30, 30, 30]), { code: ICE, from: 31, to: 33 }], "mix"],
      [20, [{ code: ICE, from: 27, to: 33 }], "mix"],
      [20, [{ code: 75, from: 17, to: 33 }], "mix"],
    ] as [number, Falls[], "mix"][]) for (const what of ["freezing rain", "heavy snow"]) expect(page(at, falls, { place }).head()!.toLowerCase().split(what).length - 1, `${what} ${at} ${JSON.stringify(falls)}: ${page(at, falls, { place }).head()}`).toBeLessThanOrEqual(1);
    // "Again" only behind what was told as likely, "likely" only behind a figure under 50%.
    expect(page(20, [{ code: 95, from: 22, to: 23, p: 20 }, { code: 95, from: 31, to: 34 }], { temp: 18, quarters: false }).head()).toMatch(/^2\d% chance of thunderstorms tonight, likely from 7 AM CST\./);
    const eighty = page(20, [{ code: 63, from: 21, to: 24, p: 45 }, { code: 95, from: 26, to: 27, p: 48 }, { code: 95, from: 31, to: 34, p: 75 }], { temp: 18 }).head()!;
    expect(eighty).toMatch(/thunderstorms from 7 AM CST/);
    expect(eighty).not.toMatch(/likely|again/);
    // After a real pause it comes again.
    expect(page(20, [{ code: ICE, from: 19, to: 21 }, { code: ICE, from: 31, to: 34 }]).head()).toMatch(/^Freezing rain now, over by 9 PM CST, again from 7 AM CST\./);
  });
  it("behind an airport's report as a sentence of its own, the first likely hour and the gravest alone", () => {
    expect(reported(page(15.5, [{ code: 95, from: 25, to: 28 }], { temp: 18 }), "Rain").head()).toMatch(/16 mi away, 25 min ago\. (.*, t|T)hunderstorms from 1 AM CST Wednesday\./);
    const canada = reported(page(16, [{ code: ICE, from: 18, to: 23, p: 85 }, { code: ICE, from: 25, to: 28, p: 85 }], { place: "Canada" }), "Rain").head()!;
    expect(canada).toMatch(/freezing rain from (about )?6 PM/i);
// All that fit, in the order of their hours, whichever is the gravest; and then the temperature stays as it was.
    expect(reported(page(17, [{ code: 95, from: 25, to: 26 }, { code: ICE, from: 30, to: 33 }]), "Rain").head()).toMatch(/ago\. Thunderstorms from 1 AM CST Wednesday, freezing rain from 6 AM CST\.$/);
    expect(reported(page(20, [{ code: ICE, from: 27, to: 29 }, { code: 95, from: 29, to: 31, p: 92 }]), "Snow").head()).toMatch(/ago\. (99% chance of f|F)reezing rain from (about )?3 AM CST, thunderstorms from 5 AM CST\./);
  });
  it("two likely dangers both, and the temperature never where one was dropped", () => {
    for (const lang of ["en", "es"] as const) {
      const two = page(17, [{ code: 73, from: 20, to: 22, p: 12 }, { code: 75, from: 25, to: 32, p: 92 }, { code: ICE, from: 32, to: 34, p: 54 }], { place: "Berlin" }).head(lang)!;
      expect(two).toMatch(lang === "en" ? /heavy snow from 1 AM \S+ Wednesday, freezing rain from 8 AM \S+\.$/ : /nieve fuerte desde la 1 .*lluvia helada desde las 8/);
    }
    expect(page(15, [{ code: 73, from: 16, to: 20, p: 70 }, { code: 95, from: 25, to: 27 }, { code: 75, from: 27, to: 30, p: 70 }, { code: ICE, from: 30, to: 34, p: 70 }]).head()).not.toMatch(/°/);
  });
  it("what falls now is live's own word: nothing \"now\" or \"possible\" is added for this hour", () => {
    const nowIs = (p: ReturnType<typeof page>, code: number, falls = true) => {
      p.f.current = { ...p.f.current, code, falls };
      return p;
    };
    // Freezing drizzle is the ice, in both languages; the morning's comes again.
    const drizzle = (rest: Falls[]) => nowIs(page(20, [{ code: 56, from: 18, to: 23 }, ...rest]), 56);
    expect(drizzle([]).head()).toMatch(/^Freezing drizzle now, over by 11 PM CST\.(?!.*freezing)/);
    expect(drizzle([]).head("es")).not.toMatch(/lluvia helada/i);
    const back = drizzle([{ code: ICE, from: 31, to: 35 }]);
    expect(back.head()).toMatch(/^Freezing drizzle now, over by 11 PM CST, freezing rain again from 7 AM CST\./);
    expect(back.head("es")).toMatch(/^Llovizna helada ahora.*, lluvia helada de nuevo desde las 7/);
    // Unlikely drizzle, and then likely ice without a pause: that has its hour.
    expect(nowIs(page(20, [{ code: 56, from: 19, to: 28, p: 40 }, { code: ICE, from: 28, to: 33, p: 95 }]), 63).head()).toMatch(/^Freezing drizzle now, freezing rain from 4 AM CST\./);
    // An hour of heavy snow that ends, while the sky's word is light snow.
    const light = nowIs(page(20, [{ code: 75, from: 18, to: 21 }]), 71);
    expect(light.head()).toMatch(/^Light snow now(?!.*heavy)/);
    expect(light.head("es")).not.toMatch(/fuerte/);
    // An airport with nothing beside a heavy hour.
    const none = page(20, [{ code: 75, from: 18, to: 24 }]);
    none.f.current.reported = { what: "", say: () => "Nothing was falling at Millbrook airport, 9 mi away, 20 min ago.", named: none.now + 1, grave: false } as unknown as typeof none.f.current.reported;
    expect(none.head()).not.toMatch(/heavy snow now/i);
    // Canada behind a report: the likely danger with its hour, no "possible" in its place.
    const canada = reported(page(20, [{ code: ICE, from: 19, to: 21, p: 60 }, { code: 75, from: 23, to: 28, p: 95 }], { place: "Canada", quarters: false }), "Rain");
    expect(canada.head()).toMatch(/heavy snow from 11 PM EST/i);
    expect(canada.head()).not.toMatch(/possible/);
    // The forecast's own "Snow" in an hour of heavy snow.
    expect(page(20, [{ code: 75, from: 17, to: 28, p: 70 }, { code: 63, from: 28, to: 33 }]).head()).toMatch(/^Heavy snow now(?!.*heavy)/);
  });
  it("a danger said with a small chance, where a later hour has far more; but not one spell about 50%", () => {
    expect(page(20, [...each(ICE, 29, [40, 90, 90, 90])]).head()).toMatch(/^50% chance of freezing rain tonight, freezing rain from 6 AM CST\./);
    expect(page(20, [...each(95, 29, [36, 90, 90])], { temp: 18 }).head()).toMatch(/^\d+% chance of thunderstorms tonight, likely from 6 AM CST\./);
    expect(page(20, each(ICE, 26, [49, 39, 47, 40, 40, 50]), { place: "Berlin" }).head()!.match(/freezing/gi)).toHaveLength(1);
  });
  it("a danger the word for now has comes again in the morning; nothing comes again that wasn't told", () => {
    const p = page(20, [{ code: 63, from: 19, to: 22 }, { code: 95, from: 31, to: 34, p: 85 }], { temp: 18 });
    p.f.current = { ...p.f.current, code: 95, falls: true };
    expect(p.head()).toMatch(/^Thunderstorms now(, over by \d+ PM CST)?, again from 7 AM CST\./);
    expect(p.head("es")).toMatch(/^Tormentas eléctricas ahora.*, de nuevo desde las 7/);
    expect(page(17, [{ code: ICE, from: 29, to: 32 }]).head()).toMatch(/^Dry [^,]*, freezing rain from 5 AM/);
  });
  it("one danger's possible hour well before its likely one, and nothing else changes", () => {
    const thunder: Falls[] = [{ code: 95, from: 15, to: 17, p: 32 }, { code: 63, from: 22, to: 28, p: 98 }, { code: 95, from: 28, to: 31, p: 70 }];
    expect(page(13, thunder, { temp: 18 }).head()).toMatch(/[Tt]hunderstorms possible from 3 PM CST, likely from 4 AM CST Wednesday/);
    expect(page(13, thunder, { temp: 18 }).head("es")).toMatch(/osibles tormentas eléctricas desde las 3 p\.\s?m\.[^,]*, probablemente desde las 4 a\.\s?m\./);
    // A figure stays where it was, and from 90% on it isn't only "likely".
    expect(page(13, [{ code: ICE, from: 15, to: 16, p: 30 }, { code: ICE, from: 20, to: 24, p: 95 }]).head()).toMatch(/^Freezing rain possible from 3 PM CST, 9\d% chance from about 8 PM CST\./);
    expect(page(13, [{ code: 95, from: 15, to: 17, p: 32 }, { code: 63, from: 22, to: 28, p: 98 }, { code: 95, from: 28, to: 31, p: 95 }], { temp: 18 }).head()).toMatch(/possible from 3 PM CST, 95% chance from 4 AM CST Wednesday/);
    // Not an hour before it, not under 20%, and not where the hour we're in has it already.
    for (const [from, p] of [[19, 32], [15, 12], [13, 32]] as const) expect(page(13.2, [{ code: ICE, from, to: from + 1, p }, { code: ICE, from: 20, to: 23, p: 90 }], { quarters: false }).head()).not.toMatch(/possible from.*8 PM/);
    // The line about the next rain keeps its own words.
    expect(page(13, thunder, { temp: 18 }).line()).not.toMatch(/likely/);
  });
  it("only where it begins the sentence, so that its hours run forward", () => {
    const nights: [number, Falls[]][] = [
      [14, [{ code: 75, from: 18, to: 20, p: 30 }, { code: ICE, from: 26, to: 29, p: 85 }, { code: 75, from: 30, to: 33, p: 85 }]],
      [13, [{ code: 75, from: 16, to: 18, p: 30 }, { code: 63, from: 20, to: 24, p: 80 }, { code: 75, from: 24, to: 28, p: 80 }]],
      [13, [{ code: 75, from: 16, to: 18, p: 30 }, { code: 63, from: 20, to: 22, p: 80 }, { code: 73, from: 22, to: 24, p: 80 }, { code: 75, from: 24, to: 28, p: 80 }]],
    ];
    for (const [at, falls] of nights)
      for (const lang of ["en", "es"] as const) {
        const head = page(at, falls, { quarters: false }).head(lang)!;
        expect(head, head).not.toMatch(lang === "en" ? /, heavy snow possible from/ : /, posible nieve fuerte/);
        expect(head).toMatch(lang === "en" ? /heavy snow/i : /nieve fuerte/i);
      }
    // Behind what falls now it's the first hour still.
    const p = page(13, [{ code: 63, from: 11, to: 15 }, { code: 95, from: 17, to: 18, p: 30 }, { code: 95, from: 22, to: 24, p: 70 }], { temp: 18 });
    expect(p.head()).toMatch(/^(Rain now, t|T)hunderstorms possible from 5 PM CST, likely from 10 PM CST/);
  });
  it("a nearly sure hour has its chance, not a milder word", () => {
    const night: Falls[] = [{ code: ICE, from: 26, to: 28, p: 30 }, { code: ICE, from: 28, to: 31, p: 95 }];
    expect(page(20, night, { quarters: false }).head()).toMatch(/^Freezing rain possible from 2 AM CST, 9\d% chance from (about )?4 AM CST\./);
    expect(page(20, night, { quarters: false }).head("es")).toMatch(/^Posible lluvia helada desde las 2 a\.\s?m\. CST, 9\d% de probabilidad desde (cerca de )?las 4/);
  });
  it("no danger loses its place for another one's hour, in nights with three", () => {
    const codes = [ICE, 75, 95];
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]])
      for (const start of [15, 18, 20]) {
        const falls = order.flatMap((k, i): Falls[] => [{ code: codes[k]!, from: start + 1 + i, to: start + 2 + i, p: 30 }, { code: codes[k]!, from: start + 5 + 3 * i, to: start + 7 + 3 * i, p: 85 }]);
        const head = page(start, falls, { quarters: false }).head()!;
        expect(head, head).not.toMatch(/, [A-Z]/);
        expect((head.match(/possible from [^,]*, (?:likely |\d+% chance )?from/g) ?? []).length, head).toBeLessThanOrEqual(1);
      }
  });
  it("a possible danger without a figure where nobody knows its hour's chance", () => {
    const p = page(20, [{ code: 75, from: 22, to: 26 }], { quarters: false });
    const f = { ...p.f, hourly: { ...p.f.hourly, precipProb: p.f.hourly.precipProb.map((_, i) => (i > 22 && i <= 26 ? null : 0)) } } as Forecast;
    expect(quietHeading(f, p.say("en"))).toMatch(/^Heavy snow possible from 10/);
  });
  it("tells the risk of thunder in the early morning when it names it", () => {
    const p = page(22, [{ code: 95, from: 31, to: 34 }], { temp: 18 });
    expect(thunderIn(p.head(), p.f, p.say("en"))).toBe(p.now + 9 * H * 1000);
  });
  it("the hour is the clock's when that changes in the night", () => {
    // November 1, 2026: 2 AM comes twice in Chicago, so 6 AM is an hour later than counted.
    for (const day of ["2026-10-31", "2027-03-13"]) {
      for (const from of [29, 30, 31, 32]) {
        const p = page(21, [{ code: ICE, from, to: 36 }], { day });
        const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric" }).format(p.now + (from - 21) * H * 1000).replace(/\s/g, " ");
        if (Number.parseInt(clock) < 9) expect(p.head(), `${day} ${from}`).toMatch(new RegExp(`from (about )?${clock}`));
        else expect(p.head(), `${day} ${from}`).toMatch(/^Dry[^,]*$/);
      }
    }
  });
});

describe("the line about the next rain, and the one under a storm that leads", () => {
  it("the next rain keeps its own words: the night's is tomorrow's, with the day's chance", () => {
    expect(page(22, [{ code: 63, from: 25, to: 28 }, { code: ICE, from: 36, to: 41 }]).line()).toMatch(/^No rain or snow today\. Next chance of freezing rain tomorrow, \d+%/);
    expect(page(22, each(63, 31, Array.from({ length: 10 }, () => 40)), { temp: 6 }).line()).toMatch(/Next chance tomorrow, 9\d%/);
  });
  it("names the ice to come up to 9 AM, likely ice only", () => {
    expect(page(20, [{ code: ICE, from: 27, to: 30 }]).ice()).toBe("Freezing rain from 3 AM CST.");
    expect(page(20, [{ code: ICE, from: 31, to: 34 }]).ice("es")).toMatch(/^Lluvia helada desde las 7/);
    for (const falls of [{ code: ICE, from: 34, to: 36 }, { code: ICE, from: 27, to: 28, p: 20 }, { code: 63, from: 27, to: 30 }]) expect(page(20, [falls]).ice()).toBeNull();
  });
  it("doesn't say that ice comes while it falls, only after a pause", () => {
    expect(page(20, [{ code: ICE, from: 17, to: 31 }]).ice()).toBeNull();
    expect(page(20, [...each(ICE, 18, [90, 90, 90, 90]), ...each(ICE, 22, [30, 30, 30, 30]), { code: ICE, from: 26, to: 30 }]).ice()).toBeNull();
    expect(page(20, [{ code: ICE, from: 17, to: 22 }, { code: ICE, from: 28, to: 31 }]).ice()).toMatch(/^Freezing rain (again )?from 4 AM CST\.$/);
  });
});
