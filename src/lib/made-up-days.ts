/** Days with everything that can fall in them, for the tests of what a day is called (day-danger.test.ts). The same ones every time. */
import type { Forecast } from "./api/forecast-shape";
import { withDayChances } from "./day-chance";
import { mixUs, type Blend } from "./us-mix";

const HOUR = 3600;
/** Midnight in New York, December 25, 2026. */
export const MIDNIGHT = Date.parse("2026-12-25T05:00:00Z") / 1000;
type Kind = "dry" | "drizzle" | "rain" | "ice" | "snow" | "heavy" | "storm";
const CODES: Record<Kind, readonly number[]> = { dry: [1, 2, 3], drizzle: [51, 53], rain: [61, 63, 65, 80], ice: [56, 66, 67], snow: [71, 73, 85], heavy: [75, 86], storm: [95, 96] };
const KINDS = Object.keys(CODES) as Kind[];
export const SOURCES = ["mix", "us", "world", "nws"] as const;
export interface MadeUp {
  f: Forecast;
  now: number;
  /** The day that has the weather, from today (0) on. */
  k: number;
  source: (typeof SOURCES)[number];
  /** One hour of it has no code. */
  hole: boolean;
}

/** `make`: the functions under test, so that an older version can be asked for the same days. */
export function madeUpDays(count: number, seed: number, make: { withDayChances: typeof withDayChances; mixUs: typeof mixUs } = { withDayChances, mixUs }): MadeUp[] {
  let s = seed;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  return Array.from({ length: count }, (_, n) => {
    const source = SOURCES[n % 4]!;
    const k = random() < 0.5 ? 0 : 1 + Math.floor(random() * 4);
    const now = MIDNIGHT + (k ? 7.3 : Math.floor(random() * 22) + random()) * HOUR;
    const time = Array.from({ length: 6 * 24 + 1 }, (_, i) => MIDNIGHT + i * HOUR);
    const kinds = time.map((): Kind => "dry");
    for (let h = 1 + Math.floor(random() * 8); h <= 24; ) {
      const [kind, long] = [pick(KINDS), pick([1, 1, 2, 3, 5, 9])];
      for (let j = h; j < h + long && j <= 24; j++) kinds[k * 24 + j] = kind;
      h += long;
    }
    const base = pick([15, 45, 75, 95]);
    const code = kinds.map((x) => pick(CODES[x]));
    // On every ninth day the hour from 10 to 11 PM has no code.
    const hole = n % 9 === 8;
    const holed = (codes: number[]) => codes.map((c, i) => (hole && i === k * 24 + 23 ? null : c));
    const chance = kinds.map((x) => (x === "dry" ? Math.floor(random() * 15) : Math.min(100, Math.max(1, Math.round(base + (random() - 0.5) * 30)))));
    const mm = kinds.map((x) => (x === "dry" ? 0 : x === "heavy" ? 2 + random() * 2 : x === "storm" ? 5 : x === "drizzle" ? 0.2 : 0.3 + random() * 2));
    const cm = kinds.map((x, i) => (x === "snow" ? mm[i]! * 0.7 : x === "heavy" ? mm[i]! : 0));
    const temp = kinds.map((x) => (x === "snow" || x === "heavy" ? -1 : x === "ice" ? -0.5 : x === "storm" ? 12 : 5));
    const all = (v: number) => time.map(() => v);
    const days = Array.from({ length: 6 }, (_, i) => MIDNIGHT + i * 24 * HOUR);
    const top = (codes: readonly number[]) => days.map((_, d) => Math.max(...codes.slice(d * 24, d * 24 + 24)));
    const quarters = time.flatMap((t, i) => (i && t > now && t <= now + 4 * HOUR ? [2700, 1800, 900, 0].map((q) => ({ t: t - q, mm: mm[i]! / 4 })) : []));
    const [lat, lon] = source === "world" ? [50.1, 8.7] : [41.7, -72.2];
    const raw = (codes: number[]) =>
      ({
        lat, lon, elevation: 80, timezone: "America/New_York", utcOffsetSeconds: -18_000, fetchedAt: now * 1000, us: source !== "world",
        minutely15: source === "mix" ? { time: quarters.map((q) => q.t), precip: quarters.map((q) => q.mm) } : null,
        current: { time: now, temp: 5, feelsLike: 5, rh: 80, code: 3, cloud: 90, isDay: 1, precip: 0, windSpeed: 3, windDir: 180, windGust: 5 },
        hourly: { time, code: holed(codes), precipProb: chance, precip: mm, snowfall: cm, temp, feelsLike: temp, dewPoint: temp, rh: all(90), cloud: codes.map((c) => [5, 30, 50, 95, 75][c] ?? 95), wind10: all(3), gust10: all(5), wind80: all(5), wind120: all(5), wind180: all(5), dir10: all(180) },
        daily: { time: days, code: top(codes), tMax: days.map(() => 12), tMin: days.map(() => -1), precipSum: days.map(() => 5), precipProbMax: days.map((_, d) => Math.max(...chance.slice(d * 24 + 1, d * 24 + 25))), windMax: days.map(() => 5), gustMax: days.map(() => 8), uvMax: days.map(() => 1) },
        ...(source === "nws" && { source: "nws" }),
      }) as unknown as Forecast;
    const own = make.withDayChances(raw(code), null, now * 1000);
    // The Blend has no freezing rain; and where it has thunder, the best match may have plain rain.
    const f = source === "mix" ? make.mixUs(make.withDayChances(raw(code.map((c, i) => (kinds[i] === "storm" ? 63 : c))), null, now * 1000), { hourly: raw(code.map((c, i) => (kinds[i] === "ice" ? 61 : c))).hourly, daily: raw(code.map((c, i) => (kinds[i] === "ice" ? 61 : c))).daily } as Blend, now) : own;
    return { f, now: now * 1000, k, source, hole };
  });
}
