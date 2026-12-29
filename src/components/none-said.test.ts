import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { useMapAlerts } from "@/hooks/use-map-alerts";
import { useOpening } from "@/hooks/use-opening";
import { PageMode } from "@/hooks/poll-as";
import { OFFICIAL_HOURS } from "@/hooks/use-official-near";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";

import { lookAtClock } from "@/lib/device-clock";
import { boxAround, LSR_HOURS } from "@/lib/nearby-reports";
import { DEFAULT_RADAR, MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import type { ModeId } from "@/modes/registry";
import { useAir } from "./broadcast/use-air";
import { useAirWarnings } from "./broadcast/use-air-warnings";
import { ModerationQueue } from "./community/moderation-queue";
import { nearbyFeed } from "./community/nearby-feed";
import { NearbyReports } from "./community/nearby-reports";
import { Feed } from "./community/feed";
import { FireSmokePanel } from "./daily/fire-smoke-panel";
import { RainfallPanel } from "./daily/rainfall-panel";
import { SevereRiskPanel, useSevereRisk } from "./daily/severe-risk-panel";
import { usePlaceWarned } from "./pro/use-place-warned";
import { WarnGenPanel } from "./pro/warngen-panel";
import { ChaserStreams } from "./radar/chaser-streams";
import { PhoneSheet, type PhoneSheetProps } from "./radar/radar-phone";
import { ReportsTab } from "./radar/reports-tab";
import { SelectionBody } from "./radar/selection-detail";
import { StormsTab } from "./radar/storms-tab";
import { useRadarData, type RadarData } from "./radar/use-radar-data";
import { WarningsTab } from "./radar/warnings-tab";

// The phone's sheet has the play button; nothing here is about the loop.
vi.mock("./radar/loop-context", () => ({ useLoop: () => ({ loop: { frames: [], index: 0, ready: [], playing: false } }), useLoopMaybe: () => null }));
vi.mock("./broadcast/use-air-measure", () => ({ useAirMeasure: () => ({ measure: (s: string) => s.length * 8, family: "x", loaded: true }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => {} }), useSearchParams: () => new URLSearchParams() }));

/**
 * Every sentence that says that nothing is there, with: no answer and no connection to get one; an empty answer from just
 * now; the same from hours ago. Only the second may say it.
 */
const NOW = Date.parse("2026-12-24T18:14:00Z");
const MIN = 60_000;
const store = useAppStore.getInitialState();
// Somebody's own place: of an example the page says nothing calming (lib/first-visit).
Object.assign(store, { location: { ...store.location, source: "search" } });
const { location: place, radiusKm } = store;
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const f = { timezone: "America/Chicago", current: {}, hourly: { time: [], precip: [], humidity: [], wind: [], gust: [] }, daily: { time: [], precip: [], precipSum: [] } } as unknown as Forecast;

type Seed = [key: readonly unknown[], data: object][];
/** `min`: how old the answers are; null for none. */
function draw(mode: ModeId, page: () => React.ReactNode, seed: Seed, min: number | null): string {
  const client = new QueryClient();
  if (min != null) for (const [key, data] of seed) client.setQueryData(key, data, { updatedAt: NOW - min * MIN });
  return words(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: mode }, createElement(page)))));
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  lookAtClock();
  onlineManager.setOnline(false);
  Object.assign(store, { hydrated: true, radar: { ...DEFAULT_RADAR, showCells: true, showTropical: true, showCams: true, showStormReports: true, showReports: true } });
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  Object.assign(store, { hydrated: false, radar: DEFAULT_RADAR });
});

const radar = (part: (d: RadarData) => React.ReactNode) =>
  function Radar() {
    return part(useRadarData({ map: null, chasersOpen: false }));
  };
const noAlerts = { alerts: [], updated: "" };
const lists: Seed = [[qk.localAlerts(place), noAlerts], [qk.nationalAlerts, noAlerts]];
const home = [place.lon, place.lat];
const tabProps = { selection: null, onFocus: () => {} };

/** The page, what it goes by, the sentence, how many minutes make it old, and the page if it isn't Radar. */
const SAID: [name: string, page: () => React.ReactNode, seed: Seed, says: RegExp, old: number, mode?: ModeId][] = [
  ["Radar's warnings", radar((data) => createElement(WarningsTab, { data, selectedId: null, onFocus: () => {} })), lists, /No (US )?tornado, severe thunderstorm or flash flood warnings within/, 3],
  ["Radar's storm cells", radar((data) => createElement(StormsTab, { data, ...tabProps })), [[qk.stormCells, { cells: [] }]], /No radar cells with rotation|No storm cells near/, 11],
  ["Radar's storm reports", radar((data) => createElement(StormsTab, { data, ...tabProps })), [[qk.stormReports(LSR_HOURS), { reports: [], hours: LSR_HOURS }]], /No storm reports/, 16],
  ["Radar's cyclones", radar((data) => createElement(StormsTab, { data, ...tabProps })), [[qk.tropical, { storms: [], updated: "" }]], /No active tropical cyclones/, 361],
  ["Daily's rivers", () => createElement(RainfallPanel, { f, now: NOW }), [[qk.floodGauges(place, Math.round(Math.min(MAX_GAUGE_RADIUS_KM, radiusKm))), { gauges: [], total: 3, judged: 3, flooding: 0 }]], /none flooding|No flooding on the rivers/, 121, "daily"],
  ["Daily's fires", () => createElement(FireSmokePanel, { f, air: undefined, now: NOW }), [[qk.wildfires(place), { fires: [], radiusKm: 250 }]], /No active wildfires within/, 361, "daily"],
];

describe("nothing is said to be there only by a recent answer", () => {
  it.each(SAID)("%s", (_, page, seed, says, old, mode = "severe") => {
    expect(draw(mode, page, seed, null)).not.toMatch(says);
    expect(draw(mode, page, seed, 1)).toMatch(says);
    expect(draw(mode, page, seed, old)).not.toMatch(says);
  });
});

/** What a hook says on a page with these answers. */
function read<T>(hook: () => T, seed: Seed, min: number | null, mode: ModeId = "severe"): T {
  let out: T | undefined;
  draw(mode, () => ((out = hook()), null), seed, min);
  return out!;
}
/** Eleven minutes go by on the clock alone. */
const sleep = () => {
  vi.setSystemTime(NOW + 11 * MIN);
  lookAtClock();
  vi.setSystemTime(NOW + 11 * MIN + 1000);
};

describe("warnings", () => {
  const phone = radar((data) => {
    const opening = useOpening();
    return createElement(PhoneSheet, { data, opening, mapped: false, items: [{ value: "alerts", label: "Warnings" }], tab: "alerts", onTab: () => {}, selection: null, detail: null, tabsInFront: false, onBack: () => {}, actions: {}, detent: "peek", barCovered: false, onDetent: () => {}, onOpen: () => {}, onLayout: () => {} } as unknown as PhoneSheetProps);
  });

  it("the phone's line on Radar waits for the country's list when only the place's is new", () => {
    const both = (min: number) => {
      const client = new QueryClient();
      client.setQueryData(qk.localAlerts(place), noAlerts, { updatedAt: NOW });
      client.setQueryData(qk.nationalAlerts, noAlerts, { updatedAt: NOW - min * MIN });
      onlineManager.setOnline(true);
      return words(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" as ModeId }, createElement(phone)))));
    };
    expect(both(1)).toMatch(/No (US )?tornado or thunderstorm warnings nearby/);
    expect(both(11)).not.toMatch(/warnings nearby/);
    expect(both(11)).toContain("Loading warnings");
  });

  it("Radar's \"none\" says how old it is, in Daily's words, by the older of its lists", () => {
    const tab = radar((data) => createElement(WarningsTab, { data, selectedId: null, onFocus: () => {} }));
    const drawn = (page: () => React.ReactNode, here: number, country: number) => {
      const client = new QueryClient();
      client.setQueryData(qk.localAlerts(place), noAlerts, { updatedAt: NOW - here * MIN });
      client.setQueryData(qk.nationalAlerts, noAlerts, { updatedAt: NOW - country * MIN });
      onlineManager.setOnline(true);
      return words(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" as ModeId }, createElement(page))))).split(" Layers ")[0]!;
    };
    onlineManager.setOnline(true);
    const daily = read(() => useOpening().opening.noWarnings?.detail, lists, 6, "daily");
    expect(daily).toBe("National Weather Service, checked 6 min ago");
    for (const page of [phone, tab]) {
      expect(drawn(page, 6, 6)).toMatch(/No (US )?tornado/);
      for (const [here, country] of [[6, 6], [0, 6], [6, 0]] as const) expect(drawn(page, here, country)).toContain(daily);
      // On a good day nobody has to read that.
      expect(drawn(page, 1, 1)).toMatch(/No (US )?tornado/);
      expect(drawn(page, 1, 1)).not.toContain("checked");
      expect(drawn(page, 11, 11)).not.toMatch(/No (US )?tornado|checked/);
    }
    // For the whole country the place's own list doesn't count, nor does one that never came have an age.
    const was = store.radar;
    Object.assign(store, { radar: { ...was, warningsView: "squares", warningsScope: "all" } });
    const never = NOW / MIN;
    expect(drawn(tab, never, 0)).toMatch(/warnings in the US right now/);
    for (const here of [never, 6]) expect(drawn(tab, here, 0)).not.toContain("checked");
    expect(drawn(tab, never, 6)).toContain(daily);
    Object.assign(store, { radar: was });
  });

  it.each([["there's no connection", false], ["nobody answers", true]])("no page says that there are none once it couldn't check: %s", async (_, says) => {
    const Lead = () => {
      const { noWarnings, notice } = useOpening().opening;
      return noWarnings?.title ?? notice?.title;
    };
    const pages = { daily: Lead, drone: Lead, angler: Lead, severe: phone } as const;
    for (const [mode, page] of Object.entries(pages) as [ModeId, () => React.ReactNode][]) {
      const after = async (min: number, warnings: object[] = []) => {
        const client = new QueryClient();
        for (const [key] of lists) {
          client.setQueryData(key, { ...noAlerts, alerts: warnings }, { updatedAt: NOW - min * MIN });
          onlineManager.setOnline(true);
          if (says) await client.prefetchQuery({ queryKey: key, queryFn: () => Promise.reject(new TypeError("Failed to fetch")), retry: false });
          onlineManager.setOnline(says);
        }
        return words(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: mode }, createElement(page)))));
      };
      expect(await after(1), mode).toMatch(/No (US )?(storm )?warnings (for|nearby)/);
      const cut = await after(3);
      expect(cut, mode).not.toMatch(/No (US )?(storm )?warnings/);
      expect(cut, mode).toMatch(/We can't check warnings right now|Warnings unavailable/);
    }
  });

  it("a list from before the device slept says nothing of now: Radar's tab, the picture on air and Pro (after a short sleep: hooks/use-opening-slept.test)", () => {
    onlineManager.setOnline(true);
    const tab = radar((data) => createElement(WarningsTab, { data, selectedId: null, onFocus: () => {} }));
    const place = { lat: store.location.lat, lon: store.location.lon };
    const usePro = () => {
      const national = useMapAlerts();
      return usePlaceWarned(national, place, Date.now(), false);
    };
    expect(read(useAirWarnings, lists, 0)).toMatchObject({ state: "ready", standsIn: false, local: { all: true } });
    expect(read(usePro, lists, 0).warned).toBeNull();
    sleep();
    expect(draw("severe", tab, lists, 0)).not.toMatch(/No (US )?(tornado|other)/);
    expect(read(useAirWarnings, lists, 0)).toMatchObject({ state: "loading", standsIn: false, old: true, local: { all: false } });
    expect(read(usePro, lists, 0).warned).toBe("unknown");
    // Asked again since: as before.
    expect(read(useAirWarnings, lists, -11.02)).toMatchObject({ state: "ready", standsIn: false, old: false });
  });

  it("on air, a place that nobody has answered for isn't covered yet, unless it's in the 48 states", () => {
    const was = store.location;
    const only: Seed = [[qk.nationalAlerts, noAlerts]];
    expect(read(useAirWarnings, only, 0).local.covered).toBe(true);
    Object.assign(store, { location: { ...was, lat: 43.65, lon: -79.38 } });
    expect(read(useAirWarnings, only, 0).local.covered).toBe("loading");
    // In Canada its own list answers: with none, and not without it.
    const abroad: Seed = [...only, [qk.localAlerts({ lat: 43.65, lon: -79.38 }), { ...noAlerts, covered: false }]];
    expect(read(useAirWarnings, abroad, 0)).toMatchObject({ canada: "failed", local: { all: false } });
    const list: Seed = [...abroad, [["hazards", "eccc"], { alerts: [], updated: "", failed: [] }]];
    expect(read(useAirWarnings, list, 0)).toMatchObject({ canada: "ready", local: { all: true } });
    expect(read(useAirWarnings, list, 11)).toMatchObject({ canada: "failed", local: { all: false } });
    // Its province tells the zone before the forecast does.
    const squall = { id: "eccc-ON-SQW-1", source: "eccc", category: "warning", event: "Snow Squall Warning", severity: "Severe", rank: 60, tags: [], expires: new Date(NOW + 60 * MIN).toISOString(), ends: null, areaDesc: "Toronto", geometry: { type: "Polygon", coordinates: [[[-80, 43], [-80, 44], [-79, 44], [-79, 43], [-80, 43]]] } };
    const over: Seed = [...abroad, [["hazards", "eccc"], { alerts: [squall], updated: "", failed: [] }]];
    expect(read(useAirWarnings, over, 0)).toMatchObject({ zone: "America/Toronto", local: { other: "Snow Squall Warning", color: "Orange" } });
    expect(read(useAirWarnings, list, 0).zone).toBeUndefined();
    // It may lack some.
    const cut: Seed = [...abroad, [["hazards", "eccc"], { alerts: [], updated: "", failed: [], unsure: true }]];
    expect(read(useAirWarnings, cut, 0)).toMatchObject({ canada: "failed", local: { all: false } });
    Object.assign(store, { location: was });
  });

  it("on air, an old list with a warning far away says nothing calming of the place, and is still the weather service's, not an archive's", () => {
    onlineManager.setOnline(true);
    const far = { id: "w", event: "Tornado Warning", severity: "Extreme", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", expires: "2026-12-24T19:00:00Z", ends: "2026-12-24T19:00:00Z", areaDesc: "Miami-Dade, FL", description: "x", hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: { type: "Polygon", coordinates: [[[-81, 25], [-80, 25], [-80, 26], [-81, 25]]] } };
    const useAired = () => useAir({ map: null, loop: null, panels: { playing: true, newest: NOW }, family: "reflectivity", place: { ...place, name: "Norman, OK" }, openingZoom: 7, scene: null, dark: false, size: { width: 1280, height: 720 } } as unknown as Parameters<typeof useAir>[0]);
    const says = (min: number) => JSON.stringify(read(useAired, [[qk.localAlerts(place), noAlerts], [qk.nationalAlerts, { alerts: [far], updated: "" }]], min).layout);
    expect(says(1)).toContain("No warnings for Norman");
    expect(says(11)).toContain("Warnings unavailable,");
    for (const picture of [says(1), says(11)]) {
      expect(picture).toContain("Miami-Dade County");
      expect(picture).toContain("radar NOAA");
      expect(picture).not.toContain("Iowa");
    }
  });
});

describe("the same of storms, reports and the rest", () => {
  const reports = radar((data) => createElement(ReportsTab, { data, ...tabProps }));
  const posts = (r: Seed[0][1] = []): Seed => [[["posts", "bbox", boxKey], r]];
  const { south, west, north, east } = boxAround(place, radiusKm);
  const boxKey = [west, south, east, north].map((v) => v.toFixed(1)).join(",");

  it("reports nearby: both the weather service and the spotters have to have answered lately", () => {
    const lsr: Seed = [[qk.stormReports(LSR_HOURS), { reports: [], hours: LSR_HOURS }]];
    expect(draw("severe", reports, [...lsr, ...posts()], 1)).toContain("No reports nearby");
    for (const [seed, min] of [[lsr, 1], [posts(), 1], [[...lsr, ...posts()], 16]] as const) expect(draw("severe", reports, seed as Seed, min)).not.toContain("No reports nearby");
  });

  it("a warning's details leave the reports inside it out until they're known", () => {
    const alert = { id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", expires: "2026-12-24T19:00:00Z", ends: "2026-12-24T19:00:00Z", areaDesc: "Cleveland, OK", sender: "", description: "x", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 35]]] } } as unknown as WeatherAlert;
    const page = radar((d) => {
      const opening = useOpening();
      return createElement(SelectionBody, { active: { kind: "alert", id: "w", alert }, data: d, opening } as unknown as React.ComponentProps<typeof SelectionBody>);
    });
    const seed: Seed = [[qk.stormReports(LSR_HOURS), { reports: [], hours: LSR_HOURS }]];
    const inside = "No storm reports inside this warning yet";
    expect(draw("severe", page, seed, 1)).toContain(inside);
    expect(draw("severe", page, seed, null)).not.toContain(inside);
    expect(draw("severe", page, seed, 16)).not.toContain(inside);
  });

  it("the severe outlook: one past its time, or an old one without a risk, is no word that there's none", () => {
    const [w, s, e, n] = [home[0]! - 1, home[1]! - 1, home[0]! + 1, home[1]! + 1];
    const risk = { type: "Feature", geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }, properties: { label: "SLGT", name: "Slight", rank: 3, fill: "#ff0" } };
    const outlook = (features: object[], expires: string): Seed => (["categorical", "tornado", "hail", "wind"] as const).map((kind) => [qk.outlook(1, kind), { day: 1, kind, features: kind === "categorical" ? features : [], valid: null, expires }]);
    const state = (seed: Seed, min: number | null) => read(useSevereRisk, seed, min, "daily").state;
    const [later, past] = ["2026-12-25T12:00:00Z", "2026-12-24T12:00:00Z"];
    expect([state(outlook([], later), 1), state(outlook([], later), 181), state(outlook([risk], later), 181), state(outlook([risk], past), 600), state([], null)]).toEqual(["none", "failed", "shown", "failed", "failed"]);
    expect(draw("daily", () => createElement(SevereRiskPanel), outlook([], later), 181)).toContain("No data. Severe storms are possible");
    // With a connection a new one is on its way: a quiet morning doesn't move the page for that.
    onlineManager.setOnline(true);
    expect([state(outlook([], later), 181), state(outlook([risk], past), 600)]).toEqual(["none", "loading"]);
    // One that was past its time when it came: SPC's file isn't renewed, and grey boxes would stay for as long as that lasts. Also while it's asked for again (11 minutes old).
    expect([state(outlook([risk], past), 1), state(outlook([], past), 1), state(outlook([risk], past), 11)]).toEqual(["failed", "failed", "failed"]);
    expect(draw("daily", () => createElement(SevereRiskPanel), outlook([risk], past), 1)).toContain("No data. Severe storms are possible");
  });

  it("today's rain isn't zero by an answer of this morning", () => {
    const midnight = Date.parse("2026-12-24T06:00:00Z") / 1000;
    const time = Array.from({ length: 72 }, (_, i) => midnight - 24 * 3600 + i * 3600);
    const seed: Seed = [[qk.recentPrecip(place), { timezone: "America/Chicago", hourly: { time, precip: time.map(() => 0) }, daily: { time: [-1, 0, 1].map((d) => midnight + d * 86_400), precip: [0, 0, 0], snow: [0, 0, 0] } }]];
    const page = () => createElement(RainfallPanel, { f, now: NOW });
    expect(draw("daily", page, seed, 1)).toContain("No rain so far today");
    expect(draw("daily", page, seed, 121)).not.toContain("No rain so far today");
    // The folded row, over the totals that an old answer has: "unavailable" only while no new one is on its way, and never "Loading" without a connection.
    const row = () => createElement(RainfallPanel, { f, now: NOW, fold: true });
    const [gone, loads] = ["Rain totals are unavailable right now.", "Loading…"];
    const says = (min: number | null) => [gone, loads].filter((s) => draw("daily", row, seed, min).includes(s));
    expect([says(1), says(121), says(null)]).toEqual([[], [gone], [gone]]);
    onlineManager.setOnline(true);
    expect([says(1), says(121), says(null)]).toEqual([[], [loads], [loads]]);
    expect(draw("daily", row, seed, 121)).toContain("Today so far");
  });

  it("spotters' posts and warnings, the moderators' list, live chasers and cameras: not before there's an answer", () => {
    const cases: [() => React.ReactNode, Seed, RegExp][] = [
      [() => createElement(Feed), [[qk.posts({ sort: "latest" }), { pages: [{ posts: [] }], pageParams: [""] }]], /No reports yet/],
      [() => createElement(ModerationQueue), [[["moderation"], { items: [], waiting: 0 }]], /Nothing to review/],
      [() => createElement(WarnGenPanel, {}), [[qk.session, { username: "ann", role: "user" }], [qk.spotterWarnings, { warnings: [] }]], /None right now/],
      [radar((data) => createElement(StormsTab, { data, ...tabProps })), [[["webcams"], { cams: [] }]], /No live cameras within/],
    ];
    for (const [page, seed, says] of cases) {
      expect(draw("severe", page, seed, 1)).toMatch(says);
      expect(draw("severe", page, seed, null)).not.toMatch(says);
    }
    const streams = (data?: object) => words(renderToStaticMarkup(createElement(ChaserStreams, { streams: { data, error: null, errorUpdateCount: 0, fetchStatus: "idle" }, chaserFor: () => null, onShowOnMap: () => {}, now: NOW } as unknown as React.ComponentProps<typeof ChaserStreams>)));
    expect(streams({ live: [], channels: [] })).toContain("No storm chasers on the list are live");
    expect(streams()).not.toContain("No storm chasers");
  });
});

describe("without a connection the lists on Radar say so: a question only waits then, and \"Loading\" would stand there for as long as that lasts", () => {
  const storms = radar((data) => createElement(StormsTab, { data, ...tabProps }));
  const reports = radar((data) => createElement(ReportsTab, { data, ...tabProps }));
  const empty: Seed = [[qk.stormCells, { cells: [] }], [qk.stormReports(LSR_HOURS), { reports: [], hours: LSR_HOURS }], [qk.tropical, { storms: [], updated: "" }], [["webcams"], { cams: [] }]];
  const missing = (html: string) => [...html.matchAll(/Couldn't load ([\w ]+)\. Check your connection and try again\./g)].map((m) => m[1]);

  it.each([["no answer", null, true], ["old empty answers", 400, false]] as const)("%s", (_, min, cams) => {
    const [a, b] = [draw("severe", storms, empty, min), draw("severe", reports, empty, min)];
    expect(missing(a)).toEqual([...(cams ? ["the live cameras"] : []), "the NEXRAD storm cells", "the NHC storms", "the NWS storm reports"]);
    expect(missing(b)).toEqual(["the NWS storm reports", "the spotter posts"]);
    for (const page of [a, b]) expect(page).not.toMatch(/Loading|No (storm|radar|reports|active)/);
    onlineManager.setOnline(true);
    for (const page of [storms, reports]) {
      expect(draw("severe", page, empty, min)).toContain("Loading");
      expect(missing(draw("severe", page, empty, min))).toEqual([]);
    }
  });

  it("what an old answer has stays listed, with that note", () => {
    const report = { id: "r", kind: "hail", typeText: "HAIL", lat: place.lat, lon: place.lon, time: new Date(NOW - 60 * MIN).toISOString(), place: "1 N Norman", state: "OK" };
    const seed: Seed = [[qk.stormReports(LSR_HOURS), { reports: [report], hours: LSR_HOURS }]];
    for (const page of [storms, reports]) expect(draw("severe", page, seed, 20)).toContain("1 N Norman");
    expect(missing(draw("severe", reports, seed, 20))).toContain("the NWS storm reports");
  });

  it("on Guam it's Guam's typhoon advisories that are missing", () => {
    const home = store.location;
    Object.assign(store, { location: { ...home, lat: 13.44, lon: 144.79, name: "Hagåtña, GU" } });
    try {
      expect(draw("severe", storms, [], null)).toContain("Guam's typhoon advisories couldn't be loaded");
    } finally {
      Object.assign(store, { location: home });
    }
  });
});

/**
 * Two sentences of Daily's that say "none" of the whole surroundings without waiting to hear who warns for the place
 * (lib/abroad-words `usListTells`): in the 48 states that's known. Each still waits for its own list.
 */
describe("in the 48 states no word is needed from the weather service, but one from the list itself", () => {
  const fires = [qk.wildfires(place), { fires: [], radiusKm: 250 }] as const;
  const official = [["stormReports", "near", place.lat.toFixed(1), place.lon.toFixed(1), Math.round(radiusKm)], { reports: [], hours: OFFICIAL_HOURS }] as const;
  const posts = [qk.posts(nearbyFeed(place, radiusKm)), { pages: [{ posts: [] }], pageParams: [""] }] as const;
  const firePage = () => createElement(FireSmokePanel, { f, air: undefined, now: NOW });
  const reportsPage = () => createElement(NearbyReports, { now: NOW });
  const LISTS: [name: string, page: () => React.ReactNode, asked: readonly unknown[], others: Seed, all: Seed, says: RegExp][] = [
    ["the wildfires", firePage, fires[0], [], [[...fires]], /No active (US )?wildfires/],
    ["the official reports", reportsPage, official[0], [[...posts]], [[...official], [...posts]], /No (US |spotter )?reports within/],
    ["the spotters' reports", reportsPage, posts[0], [[...official]], [[...official], [...posts]], /No (US |spotter )?reports within/],
  ];
  it.each(LISTS)("%s", async (_, page, asked, others, all, says) => {
    // Nobody has said who warns there. The answer is here, and empty:
    expect(draw("daily", page, all, 1)).toMatch(says);
    for (const warnings of [[], lists]) {
      // It isn't here yet, whatever else is.
      expect(draw("daily", page, [...warnings, ...others], 1)).not.toMatch(says);
      // It couldn't be had, and the page doesn't ask again just now.
      const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
      for (const [key, data] of [...warnings, ...others]) client.setQueryData(key, data, { updatedAt: NOW - MIN });
      onlineManager.setOnline(true);
      await client.prefetchQuery({ queryKey: asked, queryFn: () => Promise.reject(new Error("502")), retry: false });
      onlineManager.setOnline(false);
      expect(client.getQueryState(asked)!.status).toBe("error");
      expect(words(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(page)))))).not.toMatch(says);
    }
  });
});
