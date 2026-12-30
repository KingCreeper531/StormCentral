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
    expect(page(22, [{ code: 63, from: 31, to: 32, p: 25 }], { temp: 6 }).head()).toMatch(/^Dry until at least 6 AM CST\./);
    // Too small to be named anywhere: the night is dry, as it always was.
    expect(page(22, [{ code: 63, from: 31, to: 32, p: 12 }], { temp: 6 }).head()).toMatch(/^Dry and cloudy tonight\./);
    expect(page(22, [{ code: 63, from: 31, to: 32, p: 25 }], { temp: 6 }).head("es")).toMatch(/^Seco al menos hasta las 6 a\. ?m\. CST\. ?|^Seco al menos hasta las 6/);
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
    // In the order of their hours, the day once.
    expect(page(17, [{ code: 95, from: 25, to: 26 }, { code: ICE, from: 30, to: 33 }]).head()).toMatch(/, thunderstorms from 1 AM CST Wednesday, freezing rain from 6 AM CST\./);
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

describe("what two readers found", () => {
  it("no danger twice behind another danger, in a long winter storm", () => {
    const p = page(14, [{ code: 75, from: 18, to: 24 }, { code: ICE, from: 24, to: 29 }]);
    expect(p.head()!.match(/freezing rain/gi)).toHaveLength(1);
    expect(p.head()).toMatch(/heavy snow from about 6 PM CST, freezing rain from midnight/i);
  });
  it("the line under a storm doesn't say that ice comes while it falls, only after a pause", () => {
    expect(page(20, [{ code: ICE, from: 17, to: 31 }]).ice()).toBeNull();
    expect(page(20, [{ code: ICE, from: 17, to: 22 }, { code: ICE, from: 28, to: 31 }]).ice()).toBe("Freezing rain again from 4 AM CST.");
  });
  it("between 6 and 9 AM a chance is told as one, with what falls in that hour, and the line has the same", () => {
    const two = page(22, [{ code: 63, from: 30, to: 32, p: 45 }, { code: ICE, from: 32, to: 34, p: 25 }], { temp: 6 });
    expect(two.head()).toMatch(/^Freezing rain possible from 8 AM CST, \d+% chance of rain from about 6 AM CST\.|^\d+% chance of rain from about 6 AM CST, freezing rain possible from 8 AM CST\./);
    const mixed = page(22, [{ code: 73, from: 31, to: 32, p: 40 }, { code: ICE, from: 32, to: 33, p: 40 }]);
    expect(mixed.head()).toMatch(/40% chance of snow from about 7 AM CST/);
    expect(mixed.head()).toMatch(/freezing rain possible from 8 AM CST/i);
    const one = page(22, [{ code: 73, from: 30, to: 33, p: 30 }]);
    for (const p of [two, mixed, one]) expect(p.head()!.startsWith(p.line()!)).toBe(true);
    expect(one.line()).toMatch(/^\d+% chance of snow from about 6 AM CST$/);
  });
  it("an airport's report is a sentence of its own, and the danger another", () => {
    const p = page(15.5, [{ code: 95, from: 25, to: 28 }], { temp: 18 });
    p.f.current.reported = { say: () => "Nothing was falling at Kansas City airport, 16 mi away, 25 min ago.", named: p.now + 1, what: "", grave: false } as unknown as typeof p.f.current.reported;
    expect(p.head()).toMatch(/16 mi away, 25 min ago\. Thunderstorms from 1 AM CST Wednesday\./);
  });
  it("rain that ends has the snow of the morning behind it", () => {
    expect(page(22, [{ code: 63, from: 20, to: 24 }, { code: 73, from: 31, to: 35 }]).head()).toMatch(/^Rain now, over by midnight CST, snow from 7 AM CST\./);
  });
});

describe("four questions to every sentence, over odd evenings", () => {
  const KINDS = { "freezing rain": [ICE], "heavy snow": [75], thunderstorms: [95], "rain or snow": [63, 73, 75], snow: [73, 75], rain: [63] } as const;
  type Name = keyof typeof KINDS;
  const NAMES = /freezing rain|heavy snow|thunderstorms|rain or snow|snow|rain/gi;
  const SEEDS = Number(process.env.SEEDS ?? 3000);
  it("no kind twice, no \"from\" for what falls already, nothing certain that isn't likely in that hour, and the line as the heading", () => {
    const wrong: string[] = [];
    let named = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      let x = seed * 2654435761;
      const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
      const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
      const at = 12 + Math.floor(rnd() * 64) / 4;
      const falls: Falls[] = [];
      for (let from = Math.floor(at) + Math.floor(rnd() * 14) - 2; from < 36 && falls.length < 4; ) {
        const to = from + 1 + Math.floor(rnd() * 6);
        falls.push({ code: pick([ICE, 63, 73, 75, 95]), from, to, p: pick([25, 40, 45, 55, 70, 90]) });
        from = to + pick([0, 0, 0, 1, 4]);
      }
      const p = page(at, falls, { place: pick(["mix", "nws", "Canada", "Berlin"] as const), quarters: rnd() < 0.5, temp: falls.some((x) => ![63, 95].includes(x.code)) ? -0.5 : 6 });
      // The 15-minute amounts have no chance: what they have is said as it is.
      const sure = (hour: number) => !!p.f.minutely15 && hour < at + 4;
      const hourAt = (text: string) => {
        const [, h, half] = /^(\d+) ([AP]M)/.exec(text)!;
        const clock = (Number(h) % 12) + (half === "PM" ? 12 : 0);
        return [clock, clock + 24].find((h) => h >= Math.floor(at))!;
      };
      const has = (hour: number, name: Name, now = sure(hour)) => falls.some((f) => hour >= f.from && hour < f.to && ((f.p ?? 90) >= 50 || now) && (KINDS[name] as readonly number[]).includes(f.code));
      const [head, line, ice] = [p.head(), p.line(), p.ice()];
      const say = (what: string) => wrong.push(`${seed} ${what}: now ${at}, ${JSON.stringify(falls)}\n   ${head} | ${line} | ${ice}`);
      for (const text of [head, line, ice]) {
        const all: string[] = text?.toLowerCase().match(NAMES) ?? [];
        if (/no rain|little chance|dry today/i.test(text ?? "")) continue;
        // A small chance first and a likely hour later are two things: "25% chance of rain tonight, rain from 6 AM".
        const [once, twice] = all.filter((x, i) => all.indexOf(x) !== i || all.lastIndexOf(x) !== i);
        if (twice && !(all.filter((x) => x === once).length === 2 && new RegExp(`(chance of ${once}|${once} possible).*, ${once} (again )?from|${once} now`, "i").test(text!))) say("twice");
        for (const [, chance, name, possible, , time] of (text ?? "").matchAll(/(\d+% chance of )?(freezing rain|heavy snow|thunderstorms|rain or snow|snow|rain)( possible)?( again)? from (?:about )?(\d+ [AP]M)/gi)) {
          named++;
          const [k, hour] = [name!.toLowerCase() as Name, hourAt(time!)];
          if (!chance && !possible && !has(hour, k)) say(`${k} at ${time} isn't likely`);
          if (!chance && !possible && hour > at && has(hour - 1, k, false)) say(`${k} falls before ${time}`);
        }
      }
      const next = /^Next (.+?) about (\d+ [AP]M)/.exec(line ?? "");
      if (next && !has(hourAt(next[2]!), next[1] as Name)) say("the line is certain");
      if (next && hourAt(next[2]!) < 33 && !new RegExp(`${next[1]} from (about )?${next[2]}`, "i").test(head!)) say("the line isn't the heading");
      const until = [head, line].map((t) => /Dry until at least (\d+ [AP]M)/.exec(t ?? "")?.[1]);
      if (until[0] && until[1] && until[0] !== until[1]) say("dry until two times");
    }
    expect(named).toBeGreaterThan(SEEDS / 2);
    expect(wrong.length, wrong.slice(0, 40).join("\n")).toBe(0);
  });
});
