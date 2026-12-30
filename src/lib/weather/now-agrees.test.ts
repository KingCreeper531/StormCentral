import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { answerIn, useWordSaid } from "@/hooks/use-word-said";
import { qk } from "@/hooks/queries";
import { useAppStore } from "@/store/app-store";
import type { Forecast } from "../api/forecast-shape";
import type { AirportNow } from "../aviation/now";
import { nowWord, reportedNear, withAirport, withReported } from "../aviation/word";
import { translator } from "../i18n/core";
import "../i18n/all";
import { hourCode } from "./hour-row";
import { quietHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";

const H = 3600;
const START = Date.parse("2026-12-28T06:00:00Z") / 1000; // midnight in Chicago
const n = Array.from({ length: 72 }, (_, i) => i);
interface Shape { at?: number; code?: number; falls?: true; codes?: Record<number, number>; chance?: number; temp?: (i: number) => number; low?: number[]; mm?: number; quarters?: boolean }
/** `codes`: what falls in the hour that begins then; `at`: o'clock now. */
function page({ at = 9.2, code = 3, falls, codes = {}, chance = 90, temp = () => 1, low = [0, 0, 0], mm = 1, quarters = false }: Shape = {}) {
  const now = START + at * H;
  const wet = n.map((i) => codes[i - 1]);
  const f = {
    lat: 41.9, lon: -87.7, us: true, mixed: true, elevation: 180, timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: now * 1000,
    current: { time: now, temp: temp(Math.floor(at)), feelsLike: 0, rh: 90, code, cloud: 100, isDay: 1, ...(falls && { falls }) },
    hourly: { time: n.map((i) => START + i * H), temp: n.map(temp), code: wet.map((c) => c ?? 3), precip: wet.map((c) => (c ? mm : 0)), precipProb: wet.map((c) => (c ? chance : 3)), snowfall: n.map(() => 0), isDay: n.map(() => 1), ...Object.fromEntries(["feelsLike", "wind10", "dir10", "gust10"].map((k) => [k, n.map(() => 5)])) },
    daily: { time: [0, 1, 2].map((d) => START + d * 24 * H), code: [3, 3, 3], tMax: [40, 40, 40], tMin: low, precipProbMax: [90, 3, 3], precipSum: [4, 0, 0], windMax: [], gustMax: [], sunrise: [], sunset: [] },
    minutely15: quarters ? { time: n.slice(0, 16).map((i) => (Math.floor(now / 900) + 1 + i) * 900), precip: n.slice(0, 16).map((i) => (wet[Math.ceil(((Math.floor(now / 900) + 1 + i) * 900 - START) / H)] ? mm / 4 : 0)) } : null,
  } as unknown as Forecast;
  const read = (lang: "en" | "es" = "en") => quietHeading(f, { t: translator(lang), units: UNIT_PRESETS.imperial, now: now * 1000 })?.replace(/\s/g, " ");
  return { f, now: now * 1000, read };
}

describe("what the page says of now, in the sentence, the first hour and the sky", () => {
  const airport = (falls: string, now: number): AirportNow => ({ id: "KMDW", town: "Chicago", lat: 41.86, lon: -87.7, at: now - 9 * 60_000, falls, tempC: 0, elevM: 180 });
  const near = (falls: string, o: Shape) => {
    const { f, now } = page(o);
    const [place, list] = [{ lat: f.lat, lon: f.lon, elevM: 180 }, [airport(falls, now)]];
    const seen = withReported(withAirport(f, now, nowWord(list, place, now, f.current.temp)), f, now, reportedNear(list, place, now, f.current.temp));
    return { seen, now, icons: [9, 10, 11].map((i) => hourCode(seen, i, now)), says: quietHeading(seen, { t: translator("en"), units: UNIT_PRESETS.imperial, now })! };
  };
  it("the first hour shows the snow or ice of the airport that is named, not its own rain; the hours after are the forecast's", () => {
    // Rain is likely in this hour, though none of it falls yet by the forecast.
    const rain = { codes: { 9: 61, 10: 61, 11: 61 }, chance: 40, mm: 0.05 };
    const snow = near("-SN", rain);
    expect(snow.says).toMatch(/^Light snow at Chicago airport, 3\smi away, 9 min ago\./);
    expect(snow.icons).toEqual([71, 61, 61]);
    expect(near("-FZRA", rain).icons).toEqual([66, 61, 61]);
    // The graver one stays: the hour's own thunder, ice and snow; rain at the airport changes nothing.
    expect([near("-SN", { ...rain, codes: { 9: 95 } }).icons[0], near("-SN", { ...rain, codes: { 9: 66 } }).icons[0], near("-SN", { ...rain, codes: { 9: 75 } }).icons[0], near("-RA", { ...rain, temp: () => 4 }).icons[0]]).toEqual([95, 66, 75, 61]);
    // Where it falls by the forecast too, the word is the airport's in all of them, as before.
    expect(near("-SN", { codes: { 9: 61, 10: 61 }, code: 61, quarters: true }).icons).toEqual([71, 61, 3]);
  });
  it("the sky behind the page has the page's word, and the forecast's own where nobody has asked for one", () => {
    vi.useFakeTimers({ now: page().now, toFake: ["Date"] });
    const { f } = page({ code: 61 });
    const { location: loc } = useAppStore.getState();
    const sky = (answers: Record<string, object>) => {
      const client = new QueryClient();
      client.setQueryData(qk.forecast(loc), f);
      for (const [key, value] of Object.entries(answers)) client.setQueryData([key, "word", loc.lat, loc.lon], value);
      return renderToString(createElement(QueryClientProvider, { client }, createElement(() => useWordSaid(61))));
    };
    const word = (code: number) => ({ ...f, current: { ...f.current, code, falls: true } });
    expect(sky({})).toBe("61");
    expect(sky({ aviation: { onto: () => word(71) } })).toBe("71");
    expect(sky({ aviation: { onto: (g: Forecast, _: number, seen: (x: Forecast) => Forecast) => seen(g) }, radar: { onto: () => word(73) } })).toBe("73");
    vi.useRealTimers();
  });
  it("the sky's look at the answers asks nothing and leaves the page's own way to ask alone, whichever comes first", async () => {
    for (const skyFirst of [true, false]) {
      const client = new QueryClient();
      const key = ["aviation", "word", 41.9, -87.7];
      let asked = 0;
      const { watch, read } = answerIn<number>(client, key);
      const seen: (number | undefined)[] = [];
      const sky = () => watch(() => read() !== seen.at(-1) && seen.push(read()));
      const page = () => new QueryObserver(client, { queryKey: key, queryFn: () => Promise.resolve(++asked), staleTime: Infinity }).subscribe(() => undefined);
      const stop = (skyFirst ? [sky, page] : [page, sky]).map((start) => start());
      await vi.waitFor(() => expect(seen).toEqual([1]));
      await client.invalidateQueries();
      await vi.waitFor(() => expect(seen).toEqual([1, 2]));
      expect([asked, client.getQueryState(key)!.status, client.getQueryState(key)!.error]).toEqual([2, "success", null]);
      for (const end of stop) end();
    }
  });
});

describe("the low and high with their time", () => {
  it("the first of equal hours, and the hour whose day has the figure", () => {
    // 31 °F at 6, 7 and 8 PM.
    expect(page({ at: 15.2, temp: (i) => (i < 18 ? 3 : i < 21 ? -0.6 : 1), low: [-0.6, 0, 0] }).read()).toMatch(/Down to 31° by 6 PM CST\./);
    // 31 °F by the hours from 11 PM on; the next day's own low, 30, is of 4 AM, not of 11 PM.
    const night = { at: 19.2, temp: (i: number) => (i < 23 ? 3 : i === 28 ? -0.75 : -0.5), low: [-0.5, -1.2, 0] };
    expect(page(night).read()).toMatch(/Down to 30° by 4 AM CST\./);
    expect(page({ ...night, low: [-0.5, -0.75, 0] }).read()).toMatch(/Down to 31° by 11 PM CST\./);
  });
});

describe("rain, a turn to snow, and the dangers", () => {
  const rainy = (codes: number[]) => ({ codes: Object.fromEntries(codes.map((c, i) => [9 + i, c])), code: 61, falls: true as const, quarters: true, mm: 2 });
  it("a snow hour is named, also a single one: more can follow after midnight", () => {
    expect(page(rainy([61, 61, 71, 61, 61, 61])).read()).toMatch(/^Light rain now, snow from 11 AM/);
    // 5:12 PM: rain, snow at 10, rain at 11, and seven hours of snow from midnight on.
    const evening = page({ at: 17.2, code: 61, falls: true, quarters: true, mm: 2, codes: Object.fromEntries([17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30].map((h) => [h, h === 22 || h > 23 ? 71 : 61])) });
    expect(evening.read()).toMatch(/^Light rain now, snow from 10 PM/);
  });
  it("snow before or behind thunder or ice is named too, and the graver one first", () => {
    const read = (codes: number[], lang: "en" | "es" = "en") => page(rainy(codes)).read(lang);
    expect(read([61, 71, 71, 66, 66])).toMatch(/^Freezing rain from noon CST, snow from 10 AM CST, light rain now\./);
    expect(read([61, 95, 95, 71, 71])).toMatch(/^Thunderstorms from 10 AM CST, snow from noon CST, light rain now\./);
    expect(read([61, 71, 71, 66, 66], "es")).toMatch(/^Lluvia helada desde .*, nieve desde .*, lluvia ligera ahora\./);
    // Two dangers have the room: no snow beside them.
    expect(read([61, 95, 66, 71, 71])).toMatch(/^Thunderstorms from 10 AM CST, freezing rain from 11 AM CST, light rain now\./);
    // Too long for a small phone without it: the snow gives way, no danger does.
    const long = { codes: { 11: 61, 12: 66, 13: 71, 14: 71 }, chance: 90, quarters: false, mm: 2 };
    expect(page(long).read("es")).toMatch(/^Lluvia helada desde .*lluvia desde cerca de/);
    for (const lang of ["en", "es"] as const) expect(page(long).read(lang)!.replace(/(?<=\.) [^.]*°.*$/, "").length).toBeLessThanOrEqual(110);
    expect(page(long).read("es")).not.toMatch(/nieve/);
    // Behind an airport's own thunder or ice, too.
    const icy = page(rainy([61, 71, 71, 66, 66]));
    const report = (grave: boolean) => ({ ...icy.f, current: { ...icy.f.current, reported: { named: icy.now + 1, grave, what: "Thunderstorms", say: () => "Hail at an airport." } } }) as unknown as Forecast;
    const said = (grave: boolean) => quietHeading(report(grave), { t: translator("en"), units: UNIT_PRESETS.imperial, now: icy.now })!;
    expect(said(false)).toMatch(/snow/);
    expect(said(true)).toMatch(/^Hail at an airport\. Freezing rain from noon(?!.*snow)/);
    // Heavy snow is that snow itself.
    expect(read([61, 71, 75, 75])).toMatch(/^Heavy snow from 11 AM CST, light rain now\./);
    // Dry now, and rain first.
    const dry = page({ codes: { 11: 61, 12: 71, 13: 71, 14: 66 }, quarters: true, mm: 2 });
    expect(dry.read()).toMatch(/^Freezing rain from 2 PM CST, snow from noon CST, rain from about 11 AM CST\./);
  });
});
