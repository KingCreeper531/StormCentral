import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRadarData, type RadarData } from "@/components/radar/use-radar-data";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { destination, geometryContains, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { qk, useLocalAlerts } from "./queries";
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

/** What the pages have at `here`, before its own answer has arrived; the last answer is from `asked`. */
function at(here: LatLon, { asked, alerts }: { asked: LatLon; alerts: WeatherAlert[] }): { model: OpeningModel; radar: RadarData } {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // What a page rendered on the server starts with.
  useAppStore.getInitialState().location = { ...here, name: "Here", source: "gps" };
  const client = new QueryClient();
  client.setQueryData<AlertsResponse>(qk.localAlerts(asked), { alerts, updated: new Date(NOW).toISOString() });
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

  it("nothing says there are no warnings", () => {
    const { model, radar } = at(destination(EDGE, 200, 0.12), { asked: EDGE, alerts: [] });
    expect(model.opening).toMatchObject({ kind: "checking", calm: false, noWarnings: null });
    expect(radar.alerts.warningsLoading).toBe(true);
  });
});
