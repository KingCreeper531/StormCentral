import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { qk } from "@/hooks/queries";
import { preloadPart } from "@/hooks/use-part";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import type { IncomingStorm } from "@/lib/storm-eta";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { Doubt, LATER, UNANSWERED, withReport } from "./doubt";
import { NowBlock, NowLine, QuietHero, QuietWords, useSay } from "./now";
import { QuietFacts } from "./quiet-facts";
import { loadChart, rainAhead, RainSection } from "./rain-section";
import { doubt, wary } from "./stage";

// Drawn as on the server, a page is always in English.
const shown = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
vi.mock("@/lib/i18n/use-t", async (real) => ({ ...(await real<object>()), useLang: () => shown.lang, useT: () => translator(shown.lang) }));
vi.mock("./sky-icon", () => ({ SkyIcon: ({ name }: { name: string }) => `icon ${name}` }));

// The place the store starts with stands for one the reader chose, unless a test says otherwise.
const place = vi.hoisted(() => ({ example: false }));
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => place.example }));

const NOW = Date.parse("2026-12-24T20:00:00Z");
const TORONTO = { ...DEFAULT_LOCATION, name: "Toronto", lat: 43.65, lon: -79.38 };
const alert = (event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, headline: null, severity: "Moderate", urgency: "Expected", certainty: "Likely", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", expires: "2026-12-25T06:00:00Z", ends: "2026-12-25T06:00:00Z",
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#888", rank: 30, motion: null, geometry: null, ...o,
});
afterEach(() => {
  vi.useRealTimers();
  useAppStore.getInitialState().location = DEFAULT_LOCATION;
  setClock(0, false);
  shown.lang = "en";
});

/** What the page makes of these answers about the place's warnings. */
function model(answer?: object, { at = DEFAULT_LOCATION, canada, storms }: { at?: typeof DEFAULT_LOCATION; canada?: WeatherAlert[]; storms?: Partial<IncomingStorm>[] } = {}): OpeningModel {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  setClock(0, true);
  useAppStore.getInitialState().location = at;
  const client = new QueryClient();
  if (answer) client.setQueryData(qk.localAlerts(at), { updated: new Date(NOW).toISOString(), ...answer });
  if (canada) client.setQueryData(["hazards", "eccc"], { alerts: canada, failed: [], updated: new Date(NOW).toISOString() });
  if (storms) client.setQueryData(["stormEta", Math.round(at.lat * 100) / 100, Math.round(at.lon * 100) / 100], { storms, updated: new Date(NOW).toISOString() });
  let m: OpeningModel | undefined;
  const Page = () => ((m = useOpening({ estimate: !!storms })), null);
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return m!;
}

it("says how hard it rains only when the place's warnings are known, and none is about it", () => {
  expect(wary(model({ alerts: [] }))).toBe(false);
  expect(wary(model({ alerts: [alert("Heat Advisory")] }))).toBe(false);
  for (const event of ["Winter Storm Warning", "Flood Watch", "Special Weather Statement", "Freezing Rain Advisory", "Typhoon Watch"]) expect(wary(model({ alerts: [alert(event)] })), event).toBe(true);
});

it("no answer yet, or one with the storm warnings only, isn't no warning", () => {
  expect(wary(model())).toBe(true);
  expect(wary(model({ alerts: [], partial: true }))).toBe(true);
});

it("at the example's place its warnings count the same, though none leads", () => {
  place.example = true;
  const warned = model({ alerts: [alert("Tornado Warning")] });
  expect(warned.opening.warning).toBeNull();
  expect([doubt(warned), wary(warned)]).toEqual([Date.parse("2026-12-25T06:00:00Z"), true]);
  const quiet = model({ alerts: [] });
  expect([doubt(quiet), wary(quiet)]).toEqual([null, false]);
  expect(wary(model())).toBe(true);
  expect(wary(model({ alerts: [], partial: true }))).toBe(true);
  place.example = false;
});

it("in Canada its own weather service's list counts", () => {
  const abroad = { alerts: [], covered: false };
  expect(wary(model(abroad, { at: TORONTO }))).toBe(true); // not here yet
  expect(wary(model(abroad, { at: TORONTO, canada: [] }))).toBe(false);
  const geometry = { type: "Polygon", coordinates: [[[-81, 42], [-77, 42], [-77, 45], [-81, 45], [-81, 42]]] } as WeatherAlert["geometry"];
  expect(wary(model(abroad, { at: TORONTO, canada: [alert("Freezing Rain Warning", { source: "eccc", geometry })] }))).toBe(true);
});

describe("the next three hours under a warning the forecast missed", () => {
  const T = NOW / 1000;
  const forecast = (mm: number[]) => {
    const time = Array.from({ length: 72 }, (_, i) => T + (i - 24) * 3600);
    const all = (v: number) => time.map(() => v);
    return {
      timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: NOW, current: { time: T, temp: 12 },
      hourly: { time, temp: all(12), precip: all(0), precipProb: all(0), snowfall: all(0), code: all(0), isDay: all(1) },
      daily: { time: [], tMax: [], tMin: [] }, minutely15: { time: mm.map((_, i) => T + (i + 1) * 900), precip: mm },
    } as unknown as Forecast;
  };
  const page = (m: OpeningModel, mm: number[]) => renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Doubt, { value: doubt(m) }, createElement(RainSection, { f: forecast(mm), now: NOW }))));
  const DRY = /Dry until|Nothing measurable|No precipitation|Over by/;
  const none = Array<number>(12).fill(0);
  beforeAll(() => preloadPart(loadChart));

  it("says nothing of dry weather, and says it again once the warning is over", () => {
    for (const event of ["Flash Flood Warning", "Tornado Warning", "Severe Thunderstorm Warning"]) {
      const m = model({ alerts: [alert(event)] });
      expect(m.opening.warning, event).not.toBeNull();
      expect(page(m, none), event).toBe("");
      expect(rainAhead(forecast(none), NOW, doubt(m) != null).known).toBe(false);
    }
    expect(page(model({ alerts: [] }), none)).toMatch(/Dry until.*Nothing measurable/s);
  });

  it("nor under a winter storm's or a tropical storm's warning, which leads no page", () => {
    for (const event of ["Winter Storm Warning", "Blizzard Warning", "Ice Storm Warning", "Tropical Storm Warning"]) {
      const m = model({ alerts: [alert(event)] });
      // Not as beside a thunderstorm's: these say nothing of how severe the day's thunderstorms could be (`RiskLine`).
      expect(doubt(m), event).toBe(UNANSWERED);
      expect(page(m, none), event).toBe("");
    }
    for (const event of ["Tornado Watch", "Severe Thunderstorm Warning", "Special Marine Warning"]) expect(doubt(model({ alerts: [alert(event), alert("Tropical Storm Warning")] })), event).toBeGreaterThanOrEqual(0);
    expect(doubt(model({ alerts: [alert("High Wind Warning")] }))).toBeNull();
  });

  it("under one for a later day leaves today alone, and says nothing dry of the days ahead", () => {
    const later = (hours: number, offset?: number) => doubt(model({ alerts: [{ ...alert("Winter Storm Warning"), onset: new Date(NOW + hours * 3_600_000).toISOString() }] }), offset);
    expect([later(17), later(30)]).toEqual([UNANSWERED, LATER]);
    // To the end of the place's day it counts for today: with its midnight just past, for 23 hours.
    const sinceMidnight = (offset: number) => ((NOW / 1000 + offset) % 86_400) / 3600;
    const offset = Array.from({ length: 24 }, (_, i) => i * 3600 - 43_200).find((x) => sinceMidnight(x) < 1)!;
    expect([later(22, offset), later(25, offset)]).toEqual([UNANSWERED, LATER]);
  });

  it("keeps the rain the forecast has", () => {
    const html = page(model({ alerts: [alert("Flash Flood Warning")] }), [0, 6, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(html).toContain("Heavy rain");
    expect(html).not.toMatch(DRY);
  });

  it("keeps the heavy rain and its amount beside an airport that had light rain, only not when it begins", async () => {
    // The parts under the title come late (outside-when-needed.tsx).
    const { RainTotalLine } = await import("./rain-total-line");
    const until = NOW + 35 * 60_000;
    const wet = forecast([0, 0, 0, 0, 6, 6, 6, 6, 6, 6, 6, 6]);
    const hours = { ...wet.hourly, precip: wet.hourly.time.map((x) => (x > T + 3600 && x <= T + 6 * 3600 ? 24 : 0)), precipProb: wet.hourly.time.map((x) => (x > T + 3600 && x <= T + 6 * 3600 ? 100 : 5)) };
    const beside = (reported: object | undefined) => ({ ...wet, hourly: hours, current: { ...wet.current, reported } }) as unknown as Forecast;
    const show = (f: Forecast, value: number | null, warned = false) => renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Doubt, { value }, createElement(RainSection, { f, now: NOW, warned }))));
    const report = beside({ until, near: true });
    expect(show(beside(undefined), null)).toMatch(/Heavy rain from \d/);
    expect(show(report, until)).toMatch(/<h2[^>]*>Heavy rain<\/h2>/);
    expect(show(report, until)).not.toMatch(/Starts about|Dry|Over by/);
    // What the section hands to the line with the amount.
    const line = (missed: boolean, warned: boolean) => renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(RainTotalLine, { f: report, say: { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW }, end: NOW + 8 * 3_600_000, warned, missed })));
    // 4.7 in by the forecast, and never told as less than it has.
    expect(line(true, false)).toMatch(/Heavy at times\..*About 5\sin more by/s);
    expect(line(true, false)).not.toMatch(/usually no more/);
    expect(line(false, true)).not.toMatch(/About/);
  });

  it("names no amount beside an airport's thunderstorm or freezing rain: of that the forecast missed more", async () => {
    vi.resetModules();
    const given: { missed?: boolean; warned: boolean }[] = [];
    vi.doMock("./outside-when-needed", async (real) => ({ ...(await real<object>()), RainTotalLine: ({ missed, warned }: { missed?: boolean; warned: boolean }) => (given.push({ missed, warned }), null) }));
    const [{ RainSection: Section }, { Doubt: Unsure }] = [await import("./rain-section"), await import("./doubt")];
    const until = NOW + 35 * 60_000;
    for (const grave of [undefined, true]) {
      const f = forecast([0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
      const beside = { ...f, current: { ...f.current, reported: { until, near: true, grave } } } as unknown as Forecast;
      renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Unsure, { value: until }, createElement(Section, { f: beside, now: NOW, warned: false }))));
    }
    vi.doUnmock("./outside-when-needed");
    expect(given).toEqual([{ missed: true, warned: false }, { missed: false, warned: true }]);
  });

  it("keeps the forecast's word in the lines under a warning, where nothing says why an airport nearby has none of it", () => {
    const f = forecast(Array<number>(12).fill(3));
    const now = { ...f, current: { ...f.current, code: 3, falls: false, tempAt: null, reported: { until: NOW + 3_600_000, instead: 65 } }, daily: { time: [T - 8 * 3600], tMax: [20], tMin: [10], sunrise: [], sunset: [] } } as unknown as Forecast;
    for (const Now of [NowLine, NowBlock]) {
      const html = renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Now, { f: now, now: NOW })));
      expect(html).toContain("Heavy rain");
      expect(html).not.toContain("Overcast");
    }
  });

  it("goes on saying it where an alert doesn't lead, but not where the warnings can't be had", () => {
    expect(doubt(model({ alerts: [alert("Heat Advisory")] }))).toBeNull();
    expect(doubt(model({ alerts: [], covered: false }, { at: TORONTO, canada: [] }))).toBeNull();
    const known = { alerts: [], covered: false };
    // Environment Canada's list didn't come: "We can't tell you there are no warnings" stands there.
    const toronto = model(known, { at: TORONTO });
    expect([toronto.unanswered, doubt(toronto)]).toEqual([true, UNANSWERED]);
    expect(page(toronto, none)).not.toMatch(DRY);
    expect(page(toronto, [...none.slice(0, 4), 1, 1, ...none.slice(6)])).toMatch(/Rain/);
    // One in it that nobody can read, a list that may lack some, or an old one: "Clear" and "Dry until" would be a promise.
    for (const lacks of [{ unread: 1 }, { partial: true }]) {
      const m = model({ alerts: [], ...lacks });
      expect([m.unanswered, doubt(m)], JSON.stringify(lacks)).toEqual([true, UNANSWERED]);
      expect(page(m, none)).not.toMatch(DRY);
    }
    const good = model({ alerts: [] });
    expect([good.asking, good.unanswered, good.known]).toEqual([false, false, true]);
    const down = { ...model({ alerts: [] }), unanswered: true };
    expect(page(down, none)).not.toMatch(DRY);
    expect(doubt({ ...model({ alerts: [alert("Tornado Watch")] }), unanswered: true })).toBe(0);
  });
});

describe("a danger on the page that doesn't lead it", () => {
  const H = 3_600_000;
  const near = (m: OpeningModel, minutes = 24) => ({ ...m, tracks: [{ at: NOW + minutes * 60_000 }] as OpeningModel["tracks"] });
  const quiet = () => model({ alerts: [] });
  const midnight = Date.parse("2026-12-24T06:00:00Z") / 1000;
  const forecast = () => {
    const time = Array.from({ length: 240 }, (_, i) => midnight + i * 3600);
    const all = (v: number) => time.map(() => v);
    const days = (v: number) => Array(10).fill(v);
    return {
      timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: NOW, current: { time: NOW / 1000, temp: 12, code: 0, isDay: 1 },
      hourly: { time, temp: time.map((_, i) => 12 + Math.sin(i / 4)), precip: all(0), precipProb: all(0), snowfall: all(0), code: all(0), isDay: time.map((_, i) => (i % 24 > 7 && i % 24 < 18 ? 1 : 0)), wind10: all(3), gust10: all(5), uv: all(1), dir10: all(180), cloud: all(0) },
      daily: { time: days(0).map((_, d) => midnight + d * 86_400), tMax: days(13), tMin: days(11), code: days(0), precipSum: days(0), precipProbMax: days(0), uvMax: days(2), sunrise: days(0), sunset: days(0), gustMax: days(5), windMax: days(3), windDir: days(180) },
      minutely15: { time: Array.from({ length: 12 }, (_, i) => NOW / 1000 + (i + 1) * 900), precip: Array(12).fill(0) },
    } as unknown as Forecast;
  };
  const Facts = (props: Omit<React.ComponentProps<typeof QuietFacts>, "say">) => createElement(QuietFacts, { ...props, say: useSay(props.now) });
  const page = (m: OpeningModel, f = forecast()) => {
    const parts = [createElement(QuietHero, { key: 1, f, now: NOW }), createElement(Facts, { key: 2, f, now: NOW, air: undefined, airFailed: false }), createElement(RainSection, { key: 3, f, now: NOW })];
    return renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Doubt, { value: doubt(m) }, parts))).replace(/<!-- -->/g, "");
  };
  const DRY = { en: /\bdry\b|no rain|nothing meas|no precip|0\.00|<h1[^>]*>Clear/i, es: /\bsec[oa]\b|sin lluvia|no lloverá|nada medible|0[.,]00|<h1[^>]*>Despejado/i };

  it("is one: a storm in the list, whatever leads, or a statement or watch about one", () => {
    const cases: [string, OpeningModel][] = [
      ["a flood warning above it", near(model({ alerts: [alert("Flood Warning")] }))],
      ["only the storm", near(quiet())],
      ["warnings can't be checked", near(model())],
      ["a storm in the opening", { ...quiet(), opening: { ...quiet().opening, storm: { at: NOW + H } as OpeningModel["opening"]["storm"] } }],
      ["a statement", model({ alerts: [alert("Special Weather Statement", { headline: "A strong thunderstorm will impact Cleveland County through 3 PM" })] })],
      ["a tornado watch", model({ alerts: [alert("Tornado Watch")] })],
      ["a thunderstorm watch", model({ alerts: [alert("Severe Thunderstorm Watch")] })],
    ];
    for (const [name, m] of cases)
      for (const lang of ["en", "es"] as const) {
        shown.lang = lang;
        expect(doubt(m), name).not.toBeNull();
        expect(wary(m), name).toBe(true);
        expect(page(m), `${name}, ${lang}`).not.toMatch(DRY[lang]);
        expect(page(m), name).not.toContain("icon clear-day");
      }
    for (const lang of ["en", "es"] as const) {
      shown.lang = lang;
      expect(page(quiet())).toMatch(DRY[lang]);
      expect(page(quiet())).toContain("icon clear-day");
      expect(page(model({ alerts: [alert("Special Weather Statement", { headline: "Patchy dense fog tonight" })] }))).toMatch(DRY[lang]);
    }
  });

  it("is one at the example's place too, where the storm isn't shown", () => {
    const storm = { id: "a", arrivesAt: NOW + 12 * 60_000, level: 2, lat: 35.2, lon: -97.7, headingDeg: 90, speedKt: 40, maxHailIn: 1, tvs: null } as const;
    for (const example of [false, true]) {
      place.example = example;
      const m = model({ alerts: [] }, { storms: [storm] });
      expect([m.opening.kind, m.tracks.length, m.marks.length], String(example)).toEqual(example ? ["quiet", 0, 0] : ["storm", 1, 1]);
      expect([doubt(m), wary(m), m.tone], String(example)).toEqual([NOW + 72 * 60_000, true, "frame"]);
      for (const lang of ["en", "es"] as const) {
        shown.lang = lang;
        expect(page(m), `${example}, ${lang}`).not.toMatch(DRY[lang]);
        expect(page(m)).not.toContain("icon clear-day");
      }
      shown.lang = "en";
      expect(page(model({ alerts: [] }, { storms: [] }))).toMatch(DRY.en);
    }
    place.example = false;
  });

  it("nor does Environment Canada's forecast promise dry weather then, which has a chance and no amounts", () => {
    const canada = (chance: number) => {
      const f = forecast();
      const none = f.hourly.time.map(() => null);
      return { ...f, source: "eccc", current: { ...f.current, feelsLike: null }, hourly: { ...f.hourly, precip: none }, daily: { ...f.daily, precipSum: f.daily.time.map(() => null), precipProbMax: f.daily.time.map(() => chance) }, minutely15: { time: [], precip: [] } } as unknown as Forecast;
    };
    shown.lang = "en";
    const storm = near(quiet());
    expect(page(storm, canada(10))).not.toMatch(/10%|No data<|<h1[^>]*>Clear|Precipitation today/);
    expect(page(storm, canada(10))).toMatch(/>Clear/);
    expect(page(storm, canada(70))).toContain("70%");
    expect(page(quiet(), canada(10))).toContain("10%");
  });

  it("a statement counts by what it speaks of: a small chance of rain is said beside fog, not beside rain, ice or a storm", () => {
    const about = (description: string, o: Partial<WeatherAlert> = {}) => model({ alerts: [alert("Special Weather Statement", { headline: "Special Weather Statement issued December 24 at 1:50PM CST by NWS Norman OK", description, ...o })] });
    const says = (m: OpeningModel) => [doubt(m), wary(m)];
    const end = Date.parse("2026-12-25T06:00:00Z");
    expect(says(about("Areas of dense fog will reduce visibility to a quarter mile."))).toEqual([null, false]);
    expect(says(about("Elevated fire weather conditions this afternoon."))).toEqual([null, false]);
    expect(says(about("Light freezing drizzle may make roads slick."))).toEqual([null, true]);
    expect(says(about("Bands of snow will bring up to an inch."))).toEqual([null, true]);
    expect(says(about("At 150 PM CST, Doppler radar was tracking a strong thunderstorm near Moore."))).toEqual([end, true]);
    expect(says(about("Gusty showers are moving east."))).toEqual([end, true]);
    // Only its summary is here, or it has a storm's track.
    expect(says(about("", { lean: true }))).toEqual([end, true]);
    expect(says(about("", { motion: { fromDeg: 240, speedKt: 30 } as unknown as WeatherAlert["motion"] }))).toEqual([end, true]);
  });

  it("nothing calm is said while nobody has answered whether a warning is on, and the page keeps its room", () => {
    const hero = (m: OpeningModel, part: typeof QuietHero | typeof QuietWords) =>
      renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(part, { f: forecast(), now: NOW, asking: m.asking }))).replace(/<!-- -->/g, "");
    const room = /<span class="invisible" aria-hidden="true">(.*?)<\/span><\/span><span>/;
    const text = (html: string) => html.replace(/<[^>]+>/g, " ");
    const waiting: [string, OpeningModel][] = [["no answer", model()]];
    place.example = true;
    waiting.push(["the example's place", model()]);
    place.example = false;
    for (const [name, m] of waiting) {
      expect(m.asking, name).toBe(true);
      for (const lang of ["en", "es"] as const)
        for (const part of [QuietHero, QuietWords]) {
          shown.lang = lang;
          const html = hero(m, part);
          expect(html, name).toMatch(room);
          expect(text(html.replace(room, "")), `${name}, ${lang}`).not.toMatch(DRY[lang]);
          expect(html, name).not.toContain("icon clear-day");
          // What will stand there, letter by letter, takes its room already; the temperature is said.
          expect(text(room.exec(html)![1]!).trim()).toBe(text(/<h1[^>]*>(.*?)<\/h1>/.exec(hero(quiet(), part))![1]!).trim());
          expect(text(html.replace(room, ""))).toMatch(/\d+° (by|para)/);
        }
    }
    shown.lang = "en";
    // An answer, or that there's none to be had: no more waiting.
    for (const m of [quiet(), model({ alerts: [], partial: true }), model({ alerts: [], covered: false }, { at: TORONTO, canada: [] }), model({ alerts: [alert("Tornado Warning")] })]) expect(m.asking).toBe(false);
    expect(hero(quiet(), QuietHero)).not.toMatch(room);
  });

  it("the heading is no calmer than the line under it that says nobody can tell of warnings", () => {
    for (const lang of ["en", "es"] as const) {
      shown.lang = lang;
      expect(page(model({ alerts: [], covered: false }, { at: TORONTO })), lang).not.toMatch(DRY[lang]);
      expect(page(model({ alerts: [], covered: false }, { at: TORONTO, canada: [] })), lang).toMatch(DRY[lang]);
    }
  });

  it("the sky goes unsaid until the warning ends, or an hour after the storm", () => {
    expect(doubt(near(quiet()))).toBe(NOW + 24 * 60_000 + H);
    const flood = model({ alerts: [alert("Flash Flood Warning")] });
    expect(doubt(flood)).toBe(Date.parse("2026-12-25T06:00:00Z"));
    expect(doubt(near(flood))).toBe(Date.parse("2026-12-25T06:00:00Z"));
    expect(doubt(model({ alerts: [alert("Tornado Watch")] }))).toBe(0);
  });
});

it("an airport's report that the forecast doesn't have keeps the page from saying dry, also under a warning for later", () => {
  // Freezing drizzle 12 miles off and a winter storm warning for tomorrow: "Dry and sunny for the rest of the day" (December 28, 2026).
  for (const none of [null, LATER, UNANSWERED]) expect(withReport(none, 5)).toBe(5);
  for (const none of [null, LATER, UNANSWERED]) expect(withReport(none, undefined)).toBe(none);
  for (const until of [0, 9]) expect(withReport(until, 5)).toBe(until);
});
