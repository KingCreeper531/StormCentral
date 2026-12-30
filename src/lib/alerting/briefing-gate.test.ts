import { expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import "../i18n/all";
import { madeUpDays } from "../made-up-days";
import { briefingText } from "./extras";
import type { WatchConfig } from "./types";

/**
 * The page's sentence in a briefing beside the day's own words, which it had alone before (`alone`): nothing dangerous that
 * those name may be missing or milder. `SEEDS=28000` for more days.
 */
const cfg = { units: { temp: "F", wind: "mph" }, lang: "en" } as unknown as WatchConfig;
const KINDS: [name: string, words: RegExp, codes: number[]][] = [
  ["heavy freezing rain", /heavy freezing (?:rain|drizzle)|freezing (?:rain|drizzle)[^.]*, heavy from/i, [57, 67]],
  ["hail", /hail/i, [96, 99]],
  ["freezing rain", /freezing (?:rain|drizzle)/i, [56, 57, 66, 67]],
  ["heavy snow", /heavy snow|snow(?: from [^,.]*)?, heavy from/i, [75, 86]],
  ["thunderstorms", /thunderstorm/i, [95, 96, 99]],
  ["violent showers", /violent showers/i, [82]],
  ["heavy rain", /heavy rain/i, [65]],
  ["freezing fog", /freezing fog/i, [48]],
  ["fog", /fog/i, [45, 48]],
];
const COUNT = Number(process.env.SEEDS ?? 3000);

it("names whatever the day's own words name, as surely, once, and with its time", () => {
  const wrong: Record<string, string[]> = {};
  let told = 0;
  madeUpDays(COUNT * 3, 20261230).forEach((d, n) => {
    const hour = new Date(d.now - 5 * 3_600_000).getUTCHours();
    if (d.k || hour < 12) return;
    let f = d.f;
    // Every fourth day with fog, heavy rain and violent showers.
    if (n % 16 < 4) {
      const code = f.hourly.code.map((c, i) => (c == null ? c : c <= 3 ? (Math.floor(i / 5 + n) % 3 === 0 ? (n % 32 < 16 ? 48 : 45) : c) : [61, 63, 80].includes(c) ? (i % 2 ? 65 : 82) : c));
      const today = code.slice(Math.floor((d.now / 1000 - f.hourly.time[0]!) / 3600) + 1, 25);
      f = withDayChances({ ...f, codes: undefined, hourly: { ...f.hourly, code }, daily: { ...f.daily, code: [Math.max(...today.map((c) => c ?? 0)), ...f.daily.code.slice(1)] } } as Forecast, null, d.now);
    }
    const [was, is] = [true, false].map((alone) => briefingText(f, cfg, d.now, false, alone).replace(/[\u202f\u00a0]/g, " ").split(/ ?(?=High \d|High -)/)[0]!);
    if (was === is) return; // No sentence of the page's.
    told++;
    const say = (what: string) => (wrong[what] ??= []).push(`${n} ${d.source} ${hour}:.. ${f.hourly.code.slice(hour + 1, 34).map((c, i) => `${c}/${f.hourly.precipProb[hour + 1 + i]}`).join(" ")}\n   ${was}\n   ${is}`);
    const midnight = f.daily.time[1]!;
    const rest = is!.split(/(?<=\.) /).slice(1).join(" ");
    for (const [name, words, codes] of KINDS) {
      const ahead = f.hourly.time.flatMap((t, i) => (t * 1000 > d.now && t <= midnight && codes.includes(f.hourly.code[i] ?? -1) ? [f.hourly.precipProb[i] ?? 100] : []));
      const parts = (text: string) => text.split(/(?<=\.) |, (?!heavy from|with hail)/).filter((x) => words.test(x));
      const maybe = (x: string) => /possible|a chance of heavy/i.test(x) || (/^(\d+)% chance/.test(x) && Number.parseInt(x) < 50);
      if (!ahead.length) continue;
      if (parts(was!).length && !words.test(is!)) say(`missing: ${name}`);
      else if (parts(was!).some((x) => !maybe(x)) && Math.max(...ahead) >= 50 && parts(is!).every(maybe)) say(`milder: ${name}`);
      if (name !== "freezing rain" && name !== "fog" && parts(rest).length && new Set(parts(is!).map(maybe)).size > 1) say(`sure and possible: ${name}`);
    }
    if (/^(?:Dry|Little)/.test(is!) && rest.split(/, |(?<=\.) /).some((x) => x && !/ from | now|with hail/i.test(x))) say("dry, and a danger without a time");
    if (/(\bheavy freezing rain|\bhail|\bheavy snow)\b.*\1/i.test(rest)) say("twice");
  });
  expect(told).toBeGreaterThan(COUNT / 4);
  expect(Object.values(wrong).flat().length, Object.entries(wrong).map(([k, v]) => `== ${k}: ${v.length} of ${told}\n${v.slice(0, 5).join("\n")}`).join("\n")).toBe(0);
});
