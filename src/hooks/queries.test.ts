import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRadarData, type RadarData } from "@/components/radar/use-radar-data";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { destination, geometryContains, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { qk, useAlertsHere, useLocalAlerts } from "./queries";
import { useOpening, type OpeningModel } from "./use-opening";

vi.mock("@/lib/api/http", async (real) => ({ ...(await real<typeof import("@/lib/api/http")>()), getJson: vi.fn(async () => ({ alerts: [], updated: "" })) }));

/** NWS Tallahassee's Flash Flood Warning of 23 December 2026, 6:35 PM EST, as it was drawn (086e1e…9def). */
const FLOOD: PolygonalGeometry = { type: "Polygon", coordinates: [[[-86.04, 30.99], [-85.55, 31.2], [-85.53, 31.2], [-85.49, 31.19], [-85.49, 30.98], [-85.6, 30.83], [-85.68, 30.7], [-86.04, 30.71], [-86.04, 30.99]]] };
/** Half a kilometer inside it. To two decimals it's outside: asked for that, the NWS left the warning out and gave the next county's Tornado Watch. */
const EDGE = { lat: 31.195, lon: -85.514 };
const NOW = Date.parse("2026-12-24T00:40:00Z");

const alert = (o: Partial<WeatherAlert>): WeatherAlert => ({
  id: "flood", event: "Flash Flood Warning", headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: "2026-12-23T18:35:00-05:00", effective: "2026-12-23T18:35:00-05:00",
  expires: "2026-12-23T20:45:00-05:00", ends: "2026-12-23T20:45:00-05:00", areaDesc: "", sender: "NWS Tallahassee FL", description: "", instruction: null, hazards: {}, tags: [], color: "#8b0000", rank: 90, motion: null, geometry: FLOOD, ...o,
});
/** For whole counties: it comes without an area of its own. */
const WATCH = alert({ id: "watch", event: "Tornado Watch", rank: 75, geometry: null });

interface Answer {
  /** Null for the national list. */
  asked: LatLon | null;
  alerts: WeatherAlert[];
  /** How long ago. */
  min?: number;
}

/** What the pages have at `here` with these answers, oldest first; the last one just arrived when it doesn't say. */
function at(here: LatLon, ...answers: Answer[]): { model: OpeningModel; radar: RadarData } {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // What a page rendered on the server starts with.
  useAppStore.getInitialState().location = { ...here, name: "Here", source: "gps" };
  const client = new QueryClient();
  for (const { asked, alerts, min = 0 } of answers) {
    const updatedAt = NOW - min * 60_000;
    client.setQueryData<AlertsResponse>(asked ? qk.localAlerts(asked) : qk.nationalAlerts, { alerts, updated: new Date(updatedAt).toISOString() }, { updatedAt });
  }
  let model: OpeningModel | undefined;
  let radar: RadarData | undefined;
  const Page = () => {
    model = useOpening();
    radar = useRadarData({ map: null, chasersOpen: false });
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return { model: model!, radar: radar! };
}
const ids = ({ model, radar }: ReturnType<typeof at>) => {
  const onRadar = radar.alerts.ranked.map((r) => r.alert.id);
  expect(model.opening.alerts.map((a) => a.id)).toEqual(onRadar);
  return onRadar;
};

afterEach(() => {
  vi.useRealTimers();
  useAppStore.getInitialState().location = DEFAULT_LOCATION;
});

describe("the place's warnings", () => {
  it("are asked for to about 100 meters, like the notifications'", async () => {
    useAppStore.getInitialState().location = { lat: 31.19512, lon: -85.51409, name: "Here", source: "gps" };
    const client = new QueryClient();
    const Page = () => {
      useLocalAlerts();
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    const [query] = client.getQueryCache().findAll({ queryKey: ["alerts", "local"] });
    await client.fetchQuery(query!.options as Parameters<typeof client.fetchQuery>[0]);
    const { searchParams } = new URL(vi.mocked(getJson).mock.lastCall![0], "https://x");
    const point = { lat: Number(searchParams.get("lat")), lon: Number(searchParams.get("lon")) };
    expect(point).toEqual(EDGE);
    expect(geometryContains(FLOOD, point)).toBe(true);
  });

  it("aren't those of a spot 700 meters away: each has an answer of its own", () => {
    expect(qk.localAlerts(EDGE)).not.toEqual(qk.localAlerts({ lat: 31.2, lon: -85.51 }));
  });
});

describe("while a new position's own answer is on its way", () => {
  it("the warnings stay whose area holds it, wherever the last answer was for", () => {
    expect(ids(at(EDGE, { asked: { lat: 31.1, lon: -85.6 }, alerts: [alert({})] }))).toEqual(["flood"]);
    expect(ids(at({ lat: 31.2, lon: -85.51 }, { asked: EDGE, alerts: [alert({})] }))).toEqual([]);
  });

  it("the ones for a whole county stay on the same spot, and never come along to another place", () => {
    // Another fix of it, with the phone still on the table.
    expect(ids(at(destination(EDGE, 200, 0.12), { asked: EDGE, alerts: [alert({}), WATCH] }))).toEqual(["flood", "watch"]);
    // A county line may lie between.
    expect(ids(at(destination(EDGE, 200, 1), { asked: EDGE, alerts: [alert({}), WATCH] }))).toEqual(["flood"]);
  });

  it("a look at another town in between loses none of them", () => {
    const paris = { asked: { lat: 48.857, lon: 2.352 }, alerts: [] };
    const home = { asked: EDGE, alerts: [alert({}), WATCH], min: 2 };
    // Another fix sixty meters off: another third decimal, so an answer of its own.
    expect(ids(at(destination(EDGE, 200, 0.06), home, paris))).toEqual(["flood", "watch"]);
    // Half a kilometer down the road meanwhile.
    expect(ids(at(destination(EDGE, 200, 0.5), home, paris))).toEqual(["flood"]);
    // The town is in the next county, under the same watch.
    expect(ids(at(destination(EDGE, 200, 0.06), home, { asked: { lat: 31.4, lon: -85.5 }, alerts: [WATCH] }))).toEqual(["flood", "watch"]);
  });

  it("one stays gone that a newer answer no longer has", () => {
    const before = { asked: EDGE, alerts: [alert({}), WATCH], min: 5 };
    const inside = destination(EDGE, 200, 3);
    // Cancelled: the last answer was for a spot inside it.
    expect(ids(at(destination(EDGE, 200, 0.12), before, { asked: inside, alerts: [], min: 1 }))).toEqual(["watch"]);
    expect(ids(at(destination(EDGE, 200, 0.12), before, { asked: destination(EDGE, 200, 0.06), alerts: [], min: 1 }))).toEqual([]);
    // Updated: the answer for a town further south names it.
    const south: PolygonalGeometry = { type: "Polygon", coordinates: [[[-86.04, 30.8], [-85.6, 30.8], [-85.6, 30.71], [-86.04, 30.71], [-86.04, 30.8]]] };
    expect(ids(at(inside, before, { asked: { lat: 30.75, lon: -85.8 }, alerts: [alert({ id: "update", geometry: south, references: ["flood"] })], min: 1 }))).toEqual([]);
    // This morning's, back home after a day on the road.
    expect(ids(at(destination(EDGE, 200, 0.12), { ...before, alerts: [WATCH], min: 400 }, { asked: { lat: 31.4, lon: -85.5 }, alerts: [], min: 1 }))).toEqual([]);
  });

  it("they stay on a long drive without a signal: the cache drops the last answer half an hour after its place was left", async () => {
    useAppStore.getInitialState().location = { ...EDGE, name: "Here", source: "gps" };
    const client = new QueryClient();
    vi.mocked(getJson).mockImplementationOnce(async () => ({ alerts: [alert({}), WATCH], updated: "" }) as never);
    const shown = (use: () => WeatherAlert[]) => {
      let here: WeatherAlert[] = [];
      const Page = () => {
        here = use();
        return null;
      };
      renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
      return here.map((a) => a.id);
    };
    shown(() => useAlertsHere(useLocalAlerts().data));
    await client.fetchQuery(client.getQueryCache().getAll()[0]!.options as Parameters<typeof client.fetchQuery>[0]);
    client.clear();
    useAppStore.getInitialState().location = { ...destination(EDGE, 200, 30), name: "Here", source: "gps" };
    expect(shown(() => useAlertsHere(useLocalAlerts().data))).toEqual(["flood"]);
  });

  it("a storm still heading for it from the warning just left is said to be on its way", () => {
    const motion = { headingDeg: 45, speedKt: 40, positions: [[-85.6, 31.1]] as [number, number][], time: new Date(NOW).toISOString() };
    const tornado = alert({ id: "tornado", event: "Tornado Warning", rank: 120, motion });
    const { model, radar } = at({ lat: 31.21, lon: -85.47 }, { asked: EDGE, alerts: [tornado] });
    expect(model.opening).toMatchObject({ kind: "storm", alerts: [], storm: { title: "Tornado Warning approaching" }, notice: { about: "checking" }, noWarnings: null });
    expect(radar.alerts.ranked.filter((r) => r.inside)).toEqual([]);
  });

  it("nothing says there are no warnings", () => {
    const { model, radar } = at(destination(EDGE, 200, 0.12), { asked: EDGE, alerts: [] });
    expect(model.opening).toMatchObject({ kind: "checking", calm: false, noWarnings: null });
    expect(radar.alerts.warningsLoading).toBe(true);
  });
});
