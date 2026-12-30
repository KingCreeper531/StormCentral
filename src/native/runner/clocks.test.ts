import { afterEach, expect, it, vi } from "vitest";
import type { Forecast } from "../../lib/api/forecast-shape";
import { withDayChances } from "../../lib/day-chance";
import "../../lib/i18n/all";
import { storedForecast } from "../../lib/stored-forecast";
import { withClocks } from "./clocks";

const H = 3600;
const PLACES = [
  [41.9, -87.7, "America/Chicago", true], [40.7, -74, "America/New_York", true], [39.7, -105, "America/Denver", true], [33.4, -112, "America/Phoenix", true], [34, -118.2, "America/Los_Angeles", true],
  [61.2, -149.9, "America/Anchorage", true], [21.3, -157.8, "Pacific/Honolulu", true], [18.4, -66.1, "America/Puerto_Rico", true], [42.3, -83, "America/Detroit", true],
  [52.5, 13.4, "Europe/Berlin", false], [45.4, -75.7, "America/Toronto", false], [28.6, 77.2, "Asia/Kolkata", false], [64.1, -21.9, "Atlantic/Reykjavik", false],
] as const;
/** Codes of the hours by a small made-up chance machine, the same for a seed. */
function forecast(seed: number, [lat, lon, timezone, us]: (typeof PLACES)[number], day: string): { f: Forecast; now: number } {
  let x = seed * 2654435761;
  const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
  const noon = Date.parse(`${day}T12:00:00Z`);
  const shown = new Date(new Date(noon).toLocaleString("en-US", { timeZone: timezone }) + " UTC").getTime();
  const off = Math.round((shown - noon) / 1000);
  const start = Date.parse(`${day}T00:00:00Z`) / 1000 - off;
  const now = start + pick([8, 13, 17, 20, 22]) * H + 600;
  const n = Array.from({ length: 24 * 4 }, (_, i) => i);
  const code: number[] = [];
  const p: number[] = [];
  while (code.length < n.length) {
    const [c, chance] = [pick([1, 3, 3, 63, 66, 73, 75, 95]), pick([15, 30, 45, 55, 70, 90])];
    for (let k = 0, m = 2 + Math.floor(rnd() * 8); k < m; k++) {
      code.push(c);
      p.push(c > 50 ? chance : 2);
    }
  }
  const of = <T,>(v: (i: number) => T) => n.map(v);
  const f = {
    utcOffsetSeconds: off, lat, lon, us, mixed: us, timezone, fetchedAt: now * 1000, current: { time: now, temp: -1, code: 3 },
    hourly: { time: of((i) => start + i * H), code: code.slice(0, n.length), precipProb: p.slice(0, n.length), precip: of((i) => (code[i]! > 50 ? 1 : 0)), snowfall: of((i) => (code[i]! > 70 && code[i]! < 80 ? 0.7 : 0)), temp: of(() => -1), cloud: of(() => 100), isDay: of((i) => +(i % 24 > 7 && i % 24 < 17)) },
    daily: { time: [0, 1, 2, 3].map((d) => start + d * 24 * H), code: [3, 3, 3, 3], tMax: [1, 1, 1, 1], tMin: [-2, -2, -2, -2], precipProbMax: [90, 90, 90, 90], precipSum: [1, 1, 1, 1], gustMax: [5, 5, 5, 5], uvMax: [1, 1, 1, 1] },
  } as unknown as Forecast;
  return { f: withDayChances(f, null, now * 1000), now: now * 1000 };
}
afterEach(() => vi.unstubAllGlobals());

it("the briefing's sentences are the same without Intl, in every zone of the US and elsewhere", () => {
  let said = 0;
  const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, " ");
  for (let seed = 1; seed <= Number(process.env.SEEDS ?? 8); seed++)
    for (const place of PLACES)
      for (const lang of ["en", "es"] as const) {
        // Winter, summer, and the evening before the clocks change in the US.
        const { f, now } = forecast(seed, place, ["2026-12-29", "2026-07-04", ...(place[3] ? ["2026-10-31", "2027-03-13"] : [])][seed % (place[3] ? 4 : 2)]!);
        // By way of the runner's engine: no Intl at all.
        const real = plain(JSON.stringify(storedForecast(f, f, now, lang)));
        vi.stubGlobal("Intl", undefined);
        const own = plain(JSON.stringify(withClocks(f, () => storedForecast(f, f, now, lang))));
        expect((globalThis as { Intl?: unknown }).Intl).toBeUndefined();
        vi.unstubAllGlobals();
        expect(own, `${seed} ${place[2]}`).toBe(real);
        said += real.split('"say"').length - 1;
      }
  expect(said).toBeGreaterThan(1_000);
});
