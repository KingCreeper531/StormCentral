import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/lib/radar/intl-far";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { DEFAULT_RADAR, useAppStore, type RadarSettings } from "@/store/app-store";
import { useRadarData, type RadarData } from "./use-radar-data";

const cell = (id: string, tvs: StormCell["tvs"]): StormCell => ({ id, radar: "GLD", stormId: id, time: new Date().toISOString(), lat: 40.17, lon: -100.89, tvs, meso: null, severeHailProb: null, hailProb: null, maxHailIn: null, vil: null, maxDbz: 60, topKft: null, motion: null, rangeKm: null }) as StormCell;

/** The radar page's data with today's storm cells loaded already, as they are after a first look at the map. */
function data(settings: Partial<RadarSettings>, archiveAt: number | null = null, warnings: Partial<WeatherAlert>[] = []): RadarData {
  // What a page rendered on the server starts with.
  Object.assign(useAppStore.getInitialState(), { radar: { ...DEFAULT_RADAR, ...settings }, archiveAt });
  const client = new QueryClient();
  client.setQueryData(qk.stormCells, { cells: [cell("GLD-N1", "TVS"), cell("GLD-Q9", null)] });
  client.setQueryData(qk.nationalAlerts, { alerts: warnings, updated: "" });
  let d: RadarData | undefined;
  const Page = () => {
    d = useRadarData({ map: null, chasersOpen: false });
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return d!;
}
const ids = (d: RadarData) => d.cellList.map((c) => c.id);

describe("the storm cells the radar page works with", () => {
  afterEach(() => void Object.assign(useAppStore.getInitialState(), { radar: DEFAULT_RADAR, archiveAt: null }));

  it("are the ones the map shows: every cell, or only the detected rotations, or none", () => {
    expect(ids(data({ showCells: true, showTvs: true }))).toEqual(["GLD-N1", "GLD-Q9"]);
    expect(ids(data({ showCells: true, showTvs: false }))).toEqual(["GLD-N1", "GLD-Q9"]);
    // The measuring tool took its speed from storms nobody could see.
    expect(ids(data({ showCells: false, showTvs: true }))).toEqual(["GLD-N1"]);
    expect(ids(data({ showCells: false, showTvs: false }))).toEqual([]);
  });

  it("aren't today's while an old storm is replayed, though they're still loaded", () => {
    expect(ids(data({}, Date.parse("2018-06-01T23:00:00Z")))).toEqual([]);
  });
});

it("a warning can't be open any longer than it's in effect, also while no newer list comes in", () => {
  const until = (ends: string) => ({ id: ends, event: "Tornado Warning", geometry: null, expires: ends, ends, rank: 1 });
  vi.useFakeTimers({ now: Date.parse("2026-12-23T23:10:00Z"), toFake: ["Date"] });
  const { alerts } = data({}, null, [until("2026-12-23T18:00:00-05:00"), until("2026-12-23T18:30:00-05:00")]);
  vi.useRealTimers();
  expect(alerts.all.map((a) => a.id)).toEqual(["2026-12-23T18:30:00-05:00"]);
});

describe("the warnings the map draws while the country's list isn't here", () => {
  const NOW = Date.parse("2026-12-24T04:00:00Z");
  const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
  const { lat, lon } = useAppStore.getInitialState().location;
  const over = { type: "Polygon" as const, coordinates: [[[lon - 0.1, lat - 0.1], [lon + 0.1, lat - 0.1], [lon + 0.1, lat + 0.1], [lon - 0.1, lat - 0.1]]] };
  const alert = (id: string, more: Partial<WeatherAlert> = {}) => ({ id, event: "Tornado Warning", geometry: over, sent: at(-5), expires: at(40), ends: at(40), rank: 90, tags: [], description: "", ...more }) as unknown as WeatherAlert;
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(useAppStore.getInitialState(), { radar: DEFAULT_RADAR, archiveAt: null });
  });
  /** `country`: its list and how many minutes old it is. */
  function drawn(own: WeatherAlert[], country?: { alerts: WeatherAlert[]; min: number; made?: number }, hazards: WeatherAlert[] = [], archiveAt: number | null = null, ownMin = 0) {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    Object.assign(useAppStore.getInitialState(), { radar: { ...DEFAULT_RADAR, showWarnings: true, alertKinds: ["warning"] }, archiveAt });
    const client = new QueryClient();
    client.setQueryData(qk.localAlerts({ lat, lon }), { alerts: own, updated: at(-ownMin) }, { updatedAt: NOW - ownMin * 60_000 });
    if (country) client.setQueryData(qk.nationalAlerts, { alerts: country.alerts, updated: at(-country.min), ...(country.made != null && { listChanged: at(-country.made) }) }, { updatedAt: NOW - country.min * 60_000 });
    client.setQueryData(["hazards", "nws"], { alerts: hazards, updated: at(0), failed: [] }, { updatedAt: NOW });
    let d: RadarData | undefined;
    const Page = () => {
      d = useRadarData({ map: null, chasersOpen: false });
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    return d!;
  }
  const map = (d: RadarData) => d.alerts.map.map((a) => a.id);

  it("are the place's own with an outline, and nothing is said of the country", () => {
    const d = drawn([alert("tor"), alert("county", { event: "Hurricane Warning", geometry: null }), alert("river", { event: "Flood Warning" }), alert("ended", { ends: at(-1), expires: at(-1) })]);
    expect(map(d)).toEqual(["tor"]);
    expect(d.alerts).toMatchObject({ warnings: [], warningsLoading: true });
  });

  it("have the place's own as long as its list is recent, as its bar has; from an older one what the country's lacks is over", () => {
    const country = { alerts: [alert("far")], min: 0 };
    expect(map(drawn([alert("tor")], country))).toEqual(["far", "tor"]);
    expect(map(drawn([alert("tor")], country, [], null, 3))).toEqual(["far"]);
  });

  it("are both while the country's is old, each once and in its newest version", () => {
    const country = { alerts: [alert("far"), alert("same"), alert("before")], min: 3 };
    expect(map(drawn([alert("same"), alert("after", { references: ["before"] })], country)).sort()).toEqual(["after", "far", "same"]);
    // But the place's own list, when that is older still, brings nothing back.
    expect(map(drawn([alert("cancelled")], country, [], null, 4)).sort()).toEqual(["before", "far", "same"]);
  });

  it("have one that was sent after the country's list was made, though that has only just come", () => {
    const country = { alerts: [alert("far")], min: 0, made: 1.5 };
    expect(map(drawn([alert("new", { sent: at(-0.5) })], country)).sort()).toEqual(["far", "new"]);
    // Also with an older list of the place's; one from before that isn't in it is over then.
    expect(map(drawn([alert("new", { sent: at(-0.5) }), alert("cancelled")], country, [], null, 3))).toEqual(["far", "new"]);
  });

  it("don't have a version again whose successor has ended, nor one twice that an archive tells of under its own id", () => {
    const ended = alert("after", { references: ["before"], ends: at(-1), expires: at(-1) });
    expect(map(drawn([ended], { alerts: [alert("before")], min: 3 }))).toEqual([]);
    const vtec = (action: string) => ({ vtec: `/O.${action}.KOUN.TO.W.0045.000000T0000Z-261224T0440Z/` });
    expect(map(drawn([alert("nws", vtec("NEW"))], { alerts: [alert("iem", vtec("CON"))], min: 3 }))).toEqual(["nws"]);
  });

  it("aren't drawn a second time by the hazard map, nor over an old storm", () => {
    expect(map(drawn([alert("tor")], undefined, [alert("tor", { category: "warning" })]))).toEqual(["tor"]);
    expect(map(drawn([alert("tor")], undefined, [], Date.parse("2018-06-01T23:00:00Z")))).toEqual([]);
  });
});

describe("where no radar reaches", () => {
  const at = (lat: number, lon: number, settings: Partial<RadarSettings> = {}) => {
    const home = useAppStore.getInitialState().location;
    Object.assign(useAppStore.getInitialState(), { location: { ...home, lat, lon } });
    const { product } = data(settings);
    Object.assign(useAppStore.getInitialState(), { location: home, radar: DEFAULT_RADAR });
    return product;
  };
  it("no radar an ocean away stands in for it, unless somebody picked it", () => {
    for (const [lat, lon] of [[-14.28, -170.7], [71.29, -156.79], [51.88, -176.66], [21.16, -86.85]] as const) {
      expect(at(lat, lon)).toMatchObject({ farOff: true, isSite: false, site: null });
      expect(at(lat, lon, { source: "site", family: "velocity" })).toMatchObject({ farOff: true, isSite: false, family: "reflectivity" });
    }
    expect(at(-14.28, -170.7, { source: "site", site: "PHWA" })).toMatchObject({ farOff: false, isSite: true, site: { icao: "PHWA" } });
    // Edmonton, Berlin and Tokyo have radar on the map, only none of the U.S. ones.
    expect(at(21.16, -86.85)).toMatchObject({ unseen: true });
    expect(at(-14.28, -170.7)).toMatchObject({ unseen: true });
    for (const [lat, lon] of [[53.55, -113.49], [52.52, 13.4], [35.68, 139.69]] as const) expect(at(lat, lon), `${lat}`).toMatchObject({ farOff: true, unseen: false });
    for (const [lat, lon] of [[35.22, -97.44], [61.22, -149.9], [15.18, 145.75], [18.34, -64.93]] as const) expect(at(lat, lon)).toMatchObject({ farOff: false });
  });
});
