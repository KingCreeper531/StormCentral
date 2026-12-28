import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { setTimePrefs } from "@/lib/clock";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { setClock } from "@/lib/feeds/true-time";
import { destination } from "@/lib/geo";
import { incomingStorms } from "@/lib/storm-eta";
import { qk } from "./queries";
import { listed, useOpening } from "./use-opening";

// The place the store starts with stands for one the reader chose.
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => false }));

/** Wednesday 19 April 2023, 7:35 PM in Norman, the place the app starts with. */
const NOW = Date.parse("2023-04-20T00:35:00Z");
const warning = (o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2023-04-19T19:21:00-05:00", effective: "2023-04-19T19:21:00-05:00",
  expires: "2023-04-19T20:00:00-05:00", ends: "2023-04-19T20:00:00-05:00", areaDesc: "Cleveland, OK", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: null, ...o,
});

/** Pierre, on Norman's time too, but near where Mountain time begins: where it lies doesn't tell its zone (lib/zone-by-place). */
const PIERRE = { ...DEFAULT_LOCATION, lat: 44.37, lon: -100.35, name: "Pierre, SD" };

/** When the warning on the page ends and was sent, on a device in this zone; without the forecast unless one is given. */
function open(device: string, { alert = warning(), forecast, now = NOW, mine = false, place = DEFAULT_LOCATION, wrong = 0, server = 0 }: { /** In place of Norman. */ place?: typeof DEFAULT_LOCATION; /** How far the device's clock is ahead. */ wrong?: number; /** And our server's. */ server?: number; alert?: WeatherAlert; forecast?: string; now?: number; /** With My location on. */ mine?: boolean } = {}) {
  // What a page rendered on the server starts with.
  useAppStore.getInitialState().location = { ...place, source: mine ? "gps" : "default" };
  vi.stubEnv("TZ", device);
  // Formatters are kept until a time setting changes: the last test's were made in its zone.
  setTimePrefs({ clock: "24" });
  setTimePrefs({ clock: "auto" });
  vi.useFakeTimers({ now: now + wrong, toFake: ["Date"] });
  setClock(server - wrong, true);
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(place), { alerts: [alert], updated: new Date(now).toISOString() });
  if (forecast) client.setQueryData(qk.forecast(place), { timezone: forecast });
  let said = "";
  const Page = () => {
    const w = useOpening().opening.warning;
    said = `${w?.until} / ${w?.timing}`.replace(/[\u202f\u00a0]/g, " ");
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return said;
}

describe("a warning's times before the forecast has loaded", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    setTimePrefs({ zone: "auto" });
  });

  it("are the place's from the start, and don't change when the forecast is there", () => {
    const there = "until 8:00 PM CDT / Issued 7:21 PM CDT, 25 min left.";
    expect(open("America/New_York")).toBe(there);
    expect(open("America/New_York", { forecast: "America/Chicago" })).toBe(there);
  });

  it("are the same, and there, on a device whose clock is hours or a day off", () => {
    for (const hours of [2, -2, 24, -24]) expect(open("America/Chicago", { wrong: hours * 3_600_000 }), `${hours} h`).toBe("until 8:00 PM / Issued 7:21 PM, 25 min left.");
    setClock(0, false);
  });

  it("give the end and no countdown while our server's clock is the wrong one, and the warning stays", () => {
    vi.stubGlobal("window", {});
    for (const hours of [2, 24]) expect(open("America/Chicago", { server: hours * 3_600_000 }), `${hours} h`).toMatch(/^until (Wed )?8:00 PM \/ Issued (yesterday )?.*7:21 PM\.$/);
    vi.unstubAllGlobals();
    setClock(0, false);
  });

  it("need no zone's name for somebody whose clock reads the same", () => {
    const here = "until 8:00 PM / Issued 7:21 PM, 25 min left.";
    expect(open("America/Chicago")).toBe(here);
    expect(open("America/Chicago", { forecast: "America/Chicago" })).toBe(here);
  });

  it("name the device's zone when nothing tells the place's", () => {
    const z = (s: string) => new Date(s).toISOString();
    const alert = warning({ sent: z("2023-04-19T19:21:00-05:00"), ends: z("2023-04-19T20:00:00-05:00"), expires: z("2023-04-19T20:00:00-05:00") });
    expect(open("America/New_York", { alert, place: PIERRE })).toBe("until 9:00 PM EDT / Issued 8:21 PM EDT, 25 min left.");
    // Where it lies does.
    expect(open("America/New_York", { alert })).toBe("until 8:00 PM CDT / Issued 7:21 PM CDT, 25 min left.");
    expect(open("America/New_York", { alert, forecast: "America/Chicago" })).toBe("until 8:00 PM CDT / Issued 7:21 PM CDT, 25 min left.");
  });

  it("name the device's zone with My location on too, when the warning was written by another clock", () => {
    // A place saved on a trip, a laptop that keeps its home zone, or a county an hour away from its NWS office.
    expect(open("America/New_York", { mine: true, place: PIERRE })).toBe("until 9:00 PM EDT / Issued 8:21 PM EDT, 25 min left.");
    expect(open("America/New_York", { mine: true })).toBe("until 8:00 PM CDT / Issued 7:21 PM CDT, 25 min left.");
    expect(open("America/New_York", { mine: true, forecast: "America/Chicago" })).toBe("until 8:00 PM CDT / Issued 7:21 PM CDT, 25 min left.");
  });

  it("need no name with My location on where the device's clock is the warning's, or none is told", () => {
    const here = "until 8:00 PM / Issued 7:21 PM, 25 min left.";
    expect(open("America/Chicago", { mine: true })).toBe(here);
    const z = (s: string) => new Date(s).toISOString();
    const utc = warning({ sent: z("2023-04-19T19:21:00-05:00"), ends: z("2023-04-19T20:00:00-05:00"), expires: z("2023-04-19T20:00:00-05:00") });
    expect(open("America/Chicago", { mine: true, alert: utc })).toBe(here);
  });

  it("aren't an hour late for a warning sent in the hour before the clocks go back", () => {
    // 1:30 AM in Pierre, where it's still summer time. New York has just gone back, and its clock reads 1:30 as well.
    const night = { place: PIERRE, now: Date.parse("2026-11-01T06:35:00Z"), alert: warning({ sent: "2026-11-01T01:30:00-05:00", effective: "2026-11-01T01:30:00-05:00", ends: "2026-11-01T02:15:00-06:00", expires: "2026-11-01T02:15:00-06:00" }) };
    expect(open("America/Chicago", night)).toMatch(/^until 2:15 AM CST /);
    expect(open("America/New_York", night)).toMatch(/^until 3:15 AM EST /);
    expect(open("America/New_York", { ...night, forecast: "America/Chicago" })).toMatch(/^until 2:15 AM CST /);
  });

  it("stay in the device's zone, without a name, for somebody who chose that", () => {
    setTimePrefs({ zone: "device" });
    expect(open("America/New_York")).toBe("until 9:00 PM / Issued 8:21 PM, 25 min left.");
  });
});

describe("a country's warnings, for a rotating storm", () => {
  const MIN = 60_000;
  const q = { data: { alerts: [] as WeatherAlert[], failed: [] as string[] }, dataUpdatedAt: NOW - 12 * MIN, isError: false, failureCount: 0, fetchStatus: "fetching" };
  const state = (more: Partial<typeof q> & { data?: typeof q.data }, at = more.dataUpdatedAt ?? q.dataUpdatedAt) => {
    const { known, late } = listed({ ...q, ...more }, at, NOW);
    return known ? "known" : late ? "late" : "on its way";
  };
  it("aren't late while the new list is on its way after a pause, nor when nobody asks for them any more", () => {
    expect(state({})).toBe("on its way");
    expect(state({ failureCount: 1 })).toBe("on its way");
    expect(state({ fetchStatus: "idle" })).toBe("on its way");
    expect(state({ data: undefined })).toBe("on its way");
    expect(state({ dataUpdatedAt: NOW - MIN })).toBe("known");
  });
  it("are late once they're refused, without a connection, and when what comes is old or not whole", () => {
    expect(state({ failureCount: 2 })).toBe("late");
    expect(state({ isError: true, fetchStatus: "idle" })).toBe("late");
    expect(state({ data: undefined, isError: true })).toBe("late");
    expect(state({ fetchStatus: "paused" })).toBe("late");
    expect(state({ dataUpdatedAt: NOW - MIN }, NOW - 12 * MIN)).toBe("late");
    expect(state({ dataUpdatedAt: NOW - MIN, data: { alerts: [], failed: ["eccc"] } })).toBe("late");
  });
});

it("says under a storm warning that it can be here any minute, before the radar's times are there, and not under a flood warning", () => {
  const soon = (event: string, minutes?: number) => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const client = new QueryClient();
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [warning({ event })], updated: new Date(NOW).toISOString() });
    if (minutes != null) {
      const at = destination(DEFAULT_LOCATION, 225, (minutes * 30 * 1.852) / 60);
      const cell = { id: "TLX-A1", radar: "TLX", stormId: "A1", time: new Date(NOW).toISOString(), tvs: null, meso: 0, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, motion: { fromDeg: 225, speedKt: 30 }, ...at } as unknown as StormCell;
      const storms = incomingStorms([cell], DEFAULT_LOCATION, NOW, { inside: () => true, clear: () => false });
      expect(storms).toHaveLength(1);
      client.setQueryData(["stormEta", ...[DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon].map((x) => Math.round(x * 100) / 100)], { storms, passing: [], updated: new Date(NOW).toISOString() });
    }
    let said: string | null = null;
    const Page = () => {
      said = useOpening().soon;
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    vi.useRealTimers();
    return said;
  };
  expect(soon("Tornado Warning")).toBe("It can be here any minute.");
  expect(soon("Severe Thunderstorm Warning")).toBe("It can be here any minute.");
  expect(soon("Flash Flood Warning")).toBeNull();
  // Beside the radar's time it stays; once the storm is here, "now" says more.
  expect(soon("Tornado Warning", 25)).toBe("It can be here any minute.");
  expect(soon("Tornado Warning", 0.2)).toBeNull();
});

describe("our server's copy of the country's warnings, before the weather service has answered for the place", () => {
  const HOME = { ...DEFAULT_LOCATION, lat: 35.22, lon: -97.44 };
  const box = (east: number) => ({ type: "Polygon" as const, coordinates: [[[east - 1, 34.7], [east, 34.7], [east, 35.7], [east - 1, 35.7], [east - 1, 34.7]]] });
  const says = (early: WeatherAlert[] | null, own?: WeatherAlert[]) => {
    useAppStore.getInitialState().location = HOME;
    useAppStore.getInitialState().hydrated = true;
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const client = new QueryClient();
    client.setQueryData(["early", HOME.lat, HOME.lon], early);
    if (own) client.setQueryData(qk.localAlerts(HOME), { alerts: own, updated: new Date(NOW).toISOString() });
    let got = "";
    const Page = () => {
      const { opening } = useOpening();
      got = `${opening.warning?.name ?? "none"}, ${opening.noWarnings ? "says none" : "doesn't say none"}`;
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    return got;
  };
  afterEach(() => {
    vi.useRealTimers();
    useAppStore.getInitialState().hydrated = false;
    useAppStore.getInitialState().location = DEFAULT_LOCATION;
  });
  it("show one that holds the place, its line included", () => {
    expect(says([warning({ geometry: box(-97) })])).toBe("Tornado Warning, doesn't say none");
    expect(says([warning({ geometry: box(-97.44) })])).toBe("Tornado Warning, doesn't say none");
  });
  it("never say that there's none", () => {
    for (const early of [null, [], [warning({ geometry: box(-98) })]]) expect(says(early)).toBe("none, doesn't say none");
  });
  it("stand beside the place's own list while they're kept (early-warnings.test.ts has when), and it says nothing of none then", () => {
    const early = warning({ geometry: box(-97), early: true });
    expect(says([early], [])).toBe("Tornado Warning, doesn't say none");
    expect(says([], [])).toBe("none, says none");
  });
});
