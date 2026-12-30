import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import "../i18n/all";
import { storedForecast } from "../stored-forecast";
import { briefingText } from "./extras";
import { tomorrowSays } from "./tomorrow";

const FIXTURE = "android/app/src/test/resources/tomorrow.json";
const H = 3600;
const n = Array.from({ length: 24 * 4 }, (_, i) => i);
const PLACES = {
  chicago: { lat: 41.9, lon: -87.7, us: true, mixed: true, timezone: "America/Chicago" },
  berlin: { lat: 52.5, lon: 13.4, us: false, timezone: "Europe/Berlin" },
  delhi: { lat: 28.6, lon: 77.2, us: false, timezone: "Asia/Kolkata" },
  johns: { lat: 47.6, lon: -52.7, us: false, timezone: "America/St_Johns" },
} as const;
/** [WMO code, from, to, chance], by hours counted from midnight before the evening: 27 is 3 AM. */
type Span = [number, number, number, number | null];
interface Case { hour: number; spans: Span[]; lang?: "en" | "es"; clock?: "24"; warned?: true; place?: keyof typeof PLACES; day?: string }
/** The hour the clocks there show. */
const clockThere = (timezone: string, ms: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", hour: "numeric" }).format(ms));
function forecast({ hour, spans, place = "chicago", day = "2026-12-29" }: Case) {
  const z = PLACES[place];
  const noon = Date.parse(`${day}T12:00:00Z`);
  const off = Math.round((new Date(`${new Date(noon).toLocaleString("en-US", { timeZone: z.timezone })} UTC`).getTime() - noon) / 1000);
  const start = Date.parse(`${day}T00:00:00Z`) / 1000 - off;
  const now = start + hour * H + 420;
  const of = n.map((i) => spans.find(([, from, to]) => i > from && i <= to));
  const days = [0, 1, 2, 3];
  const inDay = (d: number) => of.filter((x, i) => x && i > d * 24 && i <= d * 24 + 24) as Span[];
  const f = {
    ...z, utcOffsetSeconds: off, fetchedAt: now * 1000, current: { time: now, temp: -1, code: 3 },
    hourly: { time: n.map((i) => start + i * H), code: of.map((x) => x?.[0] ?? 3), precipProb: of.map((x) => (x ? x[3] : 2)), precip: of.map((x) => (x && x[0] > 50 ? 1 : 0)), snowfall: of.map((x) => (x && x[0] > 70 && x[0] < 80 ? 0.7 : 0)), temp: n.map(() => -1), cloud: n.map(() => 100) },
    daily: { time: days.map((d) => start + d * 24 * H), code: days.map((d) => Math.max(3, ...inDay(d).map((x) => x[0]))), tMax: days.map(() => 1), tMin: days.map(() => -2), precipProbMax: days.map((d) => Math.max(2, ...inDay(d).map((x) => x[3] ?? 0))), precipSum: days.map(() => 0), gustMax: days.map(() => 5), uvMax: days.map(() => 1) },
  } as unknown as Forecast;
  return { f: withDayChances(f, null, now * 1000), now: now * 1000 };
}
const say = (c: Case) => {
  const { f, now } = forecast(c);
  return briefingText(f, { settings: {}, units: { temp: "F", wind: "mph" }, lang: c.lang ?? "en", clock: c.clock } as never, now, c.warned).replace(/[\u202f\u00a0]/g, " ");
};
/** What it adds alone. */
const next = (c: Case) => /(?:Tomorrow|Mañana): .*$/.exec(say(c))?.[0] ?? null;
const ICE = 66;
const NIGHT: Span[] = [[ICE, 28, 32, 90]];

describe("a briefing sent from noon on", () => {
  it("has one sentence more behind it: what begins between midnight and 9 AM", () => {
    expect(say({ hour: 20, spans: NIGHT })).toBe("Overcast. High 34°, low 28°. No rain or snow expected. Tomorrow: freezing rain from 4 AM.");
    expect(next({ hour: 12, spans: NIGHT, lang: "es" })).toBe("Mañana: lluvia helada desde las 4 a. m.");
    expect(next({ hour: 20, spans: NIGHT, clock: "24" })).toBe("Tomorrow: freezing rain from 04:00.");
    expect(next({ hour: 20, spans: NIGHT, warned: true })).toBe("Tomorrow: freezing rain from 4 AM.");
    for (const c of [{ hour: 11, spans: NIGHT }, { hour: 20, spans: [[ICE, 33, 36, 90]] }, { hour: 20, spans: [[ICE, 28, 30, 15]] }, { hour: 20, spans: [] }] as Case[]) expect(next(c), JSON.stringify(c)).toBeNull();
  });
  it("each danger by its first likely hour, or as possible; the gravest two that have room", () => {
    expect(next({ hour: 15, spans: [[ICE, 26, 28, 30], [ICE, 28, 30, 80]] })).toBe("Tomorrow: freezing rain from 4 AM.");
    expect(next({ hour: 15, spans: [[ICE, 26, 28, 30]] })).toBe("Tomorrow: freezing rain possible from 2 AM.");
    expect(next({ hour: 15, spans: [[95, 26, 28, 30]], lang: "es" })).toBe("Mañana: posibles tormentas eléctricas desde las 2 a. m.");
    expect(next({ hour: 15, spans: [[75, 25, 28, 90], [ICE, 28, 30, 80]] })).toBe("Tomorrow: heavy snow from 1 AM, freezing rain from 4 AM.");
    expect(next({ hour: 15, spans: [[67, 28, 30, 90]] })).toBe("Tomorrow: heavy freezing rain from 4 AM.");
    expect(next({ hour: 15, spans: [[96, 28, 30, 90]] })).toBe("Tomorrow: thunderstorms with hail from 4 AM.");
    expect(next({ hour: 15, spans: [[48, 28, 30, 0]] })).toBe("Tomorrow: freezing fog from 4 AM.");
    // A likely one goes before a graver one that's possible.
    expect(next({ hour: 15, spans: [[67, 25, 26, 30], [95, 28, 30, 90]] })).toMatch(/thunderstorms from 4 AM/);
  });
  it("not what falls before midnight and goes on; after a pause it comes again", () => {
    expect(next({ hour: 15, spans: [[ICE, 21, 28, 90]] })).toBeNull();
    expect(next({ hour: 15, spans: [[ICE, 21, 24, 90], [ICE, 25, 28, 60]] })).toBeNull();
    expect(next({ hour: 15, spans: [[ICE, 21, 24, 90], [63, 24, 29, 90], [ICE, 29, 32, 90]] })).toBe("Tomorrow: freezing rain again from 5 AM.");
    // Only possible in the evening, and likely after it.
    expect(next({ hour: 20, spans: [[ICE, 23, 24, 15], [ICE, 24, 25, 30], [ICE, 25, 26, 45], [ICE, 26, 30, 75]] })).toBe("Tomorrow: freezing rain from 2 AM.");
  });
  it("rain or snow only where it's likely, without a danger, and today has none", () => {
    expect(next({ hour: 15, spans: [[63, 27, 30, 90]] })).toBe("Tomorrow: rain from 3 AM.");
    expect(next({ hour: 15, spans: [[73, 27, 30, 90]] })).toBe("Tomorrow: snow from 3 AM.");
    expect(next({ hour: 15, spans: [[73, 27, 29, 90], [63, 29, 31, 90]] })).toBe("Tomorrow: rain or snow from 3 AM.");
    for (const spans of [[[63, 27, 30, 40]], [[63, 17, 19, 90], [63, 27, 30, 90]], [[63, 22, 30, 90]]] as Span[][]) expect(next({ hour: 15, spans }), JSON.stringify(spans)).toBeNull();
    expect(next({ hour: 15, spans: [[63, 25, 28, 90], [ICE, 28, 30, 70]] })).toBe("Tomorrow: freezing rain from 4 AM.");
  });
  it("no snow where none falls, whatever comes after 9 AM", () => {
    const july = (spans: Span[]) => next({ hour: 15, spans, day: "2026-07-10" });
    expect(july([[63, 29, 34, 80], [95, 34, 37, 80]])).toBe("Tomorrow: rain from 5 AM.");
    expect(july([[63, 29, 33, 80], [ICE, 33, 36, 80]])).toBe("Tomorrow: rain from 5 AM.");
    expect(july([[73, 29, 37, 80], [86, 37, 39, 80]])).toBe("Tomorrow: snow from 5 AM.");
    expect(july([[63, 29, 31, 80], [95, 31, 32, 15], [63, 32, 34, 80]])).toBe("Tomorrow: rain from 5 AM.");
    expect(july([[63, 29, 31, 80], [ICE, 31, 32, 12], [63, 32, 34, 80]])).toBe("Tomorrow: rain from 5 AM.");
    expect(july([[68, 29, 31, 80]])).toBe("Tomorrow: rain or snow from 5 AM.");
    expect(july([[85, 29, 31, 80]])).toBe("Tomorrow: snow from 5 AM.");
  });
  it("the hour a danger begins, and the one it gets worse", () => {
    expect(next({ hour: 15, spans: [[ICE, 25, 29, 90], [67, 29, 32, 90]] })).toBe("Tomorrow: freezing rain from 1 AM, heavy from 5 AM.");
    expect(next({ hour: 15, spans: [[95, 25, 29, 90], [96, 29, 32, 90]] })).toBe("Tomorrow: thunderstorms from 1 AM, with hail from 5 AM.");
    expect(next({ hour: 15, spans: [[95, 25, 29, 90], [96, 29, 32, 90]], lang: "es" })).toBe("Mañana: tormentas eléctricas desde la 1 a. m., con granizo desde las 5 a. m.");
    expect(next({ hour: 15, spans: [[95, 24, 27, 90], [ICE, 27, 30, 90]] })).toBe("Tomorrow: thunderstorms from 12 AM, freezing rain from 3 AM.");
  });
  it("nothing where Android's background script can't tell the hour: no Intl, outside the US, a day that hasn't 24 hours", () => {
    const { f } = forecast({ hour: 20, spans: NIGHT, place: "berlin", day: "2026-10-24" });
    const time = f.daily.time.map((t, i) => (i > 1 ? t + H : t));
    const longer = { ...f, daily: { ...f.daily, time } } as Forecast;
    expect(tomorrowSays(longer, "2026-10-25", "en")).not.toBeNull();
    vi.stubGlobal("Intl", undefined);
    const [changed, usual] = [longer, f].map((x) => tomorrowSays(x, "2026-10-25", "en"));
    vi.unstubAllGlobals();
    expect(changed).toBeNull();
    expect(usual).not.toBeNull();
  });
  it("is by the place's own clock, in the nights it changes and where it's half an hour off", () => {
    for (const [place, day] of [["chicago", "2026-10-31"], ["chicago", "2027-03-13"], ["berlin", "2026-10-24"], ["berlin", "2027-03-27"], ["johns", "2026-10-31"], ["johns", "2027-03-13"], ["delhi", "2026-12-29"]] as const)
      for (const from of [28, 29, 30, 31]) {
        const c: Case = { hour: 20, spans: [[ICE, from, from + 3, 90]], place, day };
        const { f } = forecast(c);
        const hour = clockThere(PLACES[place].timezone, f.hourly.time[from]! * 1000);
        expect(next(c), `${place} ${day} ${from}`).toBe(hour < 9 ? `Tomorrow: freezing rain from ${hour} AM.` : null);
      }
  });
  it("Android's background script, which has no Intl, writes the same, but for the forecast's one offset outside the US", () => {
    for (const place of ["chicago", "berlin", "delhi"] as const) {
      const { f } = forecast({ hour: 20, spans: NIGHT, place });
      const real = tomorrowSays(f, "2026-12-30", "es");
      vi.stubGlobal("Intl", undefined);
      const own = tomorrowSays(f, "2026-12-30", "es");
      vi.unstubAllGlobals();
      expect(own).toEqual(real);
    }
  });
});

/** Odd days, the same for the page and for Android (TomorrowTest). `WRITE=1` writes them anew. */
function* odd(count: number): Generator<Case> {
  for (let seed = 1; seed <= count; seed++) {
    let x = seed * 2654435761;
    const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
    const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
    const hour = pick([9, 12, 15, 17, 20, 23]);
    const spans: Span[] = [];
    for (let from = hour + Math.floor(rnd() * 14); from < 36 && spans.length < 5; ) {
      const to = from + 1 + Math.floor(rnd() * 5);
      spans.push([pick([ICE, 56, 67, 63, 73, 75, 95, 96, 48]), from, to, pick([12, 25, 40, 55, 90])]);
      from = to + pick([0, 0, 1, 2, 4]);
    }
    yield { hour, spans, place: pick(["chicago", "chicago", "berlin", "delhi", "johns"] as const), ...(rnd() < 0.4 && { lang: "es" as const }), ...(rnd() < 0.3 && { clock: "24" as const }), ...(rnd() < 0.15 && { warned: true as const }) };
  }
}
it("Android says the same of the same days", async () => {
  const cases = [...odd(Number(process.env.CASES ?? 60))].map((c) => {
    const { f, now } = forecast(c);
    const s = storedForecast(f, f, now, c.lang ?? "en");
    return JSON.parse(JSON.stringify({ now, lang: c.lang ?? "en", h24: c.clock === "24", warned: !!c.warned, stored: { ...s, days: s.days.slice(0, 1), hours: s.hours.slice(0, 24 - c.hour) }, is: say(c) })) as unknown;
  });
  if (process.env.WRITE) writeFileSync(process.env.WRITE === "1" ? FIXTURE : process.env.WRITE, `[\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
  else expect(cases).toEqual(((await import("../../../android/app/src/test/resources/tomorrow.json")) as unknown as { default: unknown[] }).default);
});
it("tells every likely danger that begins then as far as there's room, none that isn't there, and stays short", () => {
  const wrong: string[] = [];
  let told = 0;
  const codes: [string, number[]][] = [["heavy freezing rain", [57, 67]], ["freezing rain", [56, 57, 66, 67]], ["thunderstorms with hail", [96]], ["heavy snow", [75]], ["thunderstorms", [95, 96]], ["freezing fog", [48]], ["rain or snow", [63, 73]], ["rain", [63]], ["snow", [73]]];
  for (const c of odd(Number(process.env.SEEDS ?? 3000))) {
    if (c.hour < 12) continue;
    const text = next({ ...c, lang: "en", clock: undefined });
    const es = next({ ...c, lang: "es", clock: undefined });
    const oops = (what: string) => wrong.push(`${what}: ${JSON.stringify(c)}\n   ${say({ ...c, lang: "en", clock: undefined })}\n   ${es}`);
    if ((text?.length ?? 0) > 62 || (es?.length ?? 0) > 81) oops("long");
    const p = (h: number, list: number[]) => c.spans.find(([code, from, to]) => h >= from && h < to && list.includes(code))?.[3] ?? 0;
    const sure = (h: number, list: number[]) => p(h, list) >= 50 || (list.includes(48) && c.spans.some(([code, from, to]) => code === 48 && h >= from && h < to));
    const items = [...(text ?? "").replace(/(freezing rain)( again)? from (\d+ AM), heavy from/, "$1$2 from $3, heavy freezing rain from").replace(/(thunderstorms)( again)? from (\d+ AM), with hail from/, "$1$2 from $3, thunderstorms with hail from").matchAll(/(heavy freezing rain|freezing rain|thunderstorms with hail|heavy snow|thunderstorms|freezing fog|rain or snow|rain|snow)( possible)?( again)? from (\d+) AM/g)].map((m) => ({ what: m[1]!, possible: !!m[2], hour: 24 + (Number(m[4]) % 12) }));
    for (const x of items) {
      told++;
      const list = codes.find(([k]) => k === x.what)![1];
      if (x.possible ? p(x.hour, list) < 10 || p(x.hour, list) >= 50 : !sure(x.hour, list)) oops(`${x.what} isn't so at ${x.hour}`);
      if (!x.possible && sure(x.hour - 1, list)) oops(`${x.what} falls before ${x.hour}`);
    }
    // One danger likely, begun by nothing before midnight: it's told, unless two others are.
    for (const [what, list] of codes.slice(0, 6)) {
      const first = [24, 25, 26, 27, 28, 29, 30, 31, 32].find((h) => sure(h, list));
      const before = [21, 22, 23].some((h) => p(h, list) > 0 || sure(h, list));
      const has = items.some((x) => x.what.includes(what) || (what === "freezing rain" && x.what.includes(what)) || (what === "thunderstorms" && x.what.startsWith(what)));
      if (first !== undefined && !before && !has && !items.some((x) => !x.possible)) oops(`${what} from ${first} is missing`);
    }
  }
  expect(told).toBeGreaterThan(500);
  expect(wrong.length, wrong.slice(0, 20).join("\n")).toBe(0);
});
