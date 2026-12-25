import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { useAppStore } from "@/store/app-store";
import { useMapAlerts } from "./use-map-alerts";

const NOW = Date.UTC(2027, 0, 1, 0, 20);
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const box = (lon: number) => ({ type: "Polygon" as const, coordinates: [[[lon, 35], [lon + 1, 35], [lon + 1, 36], [lon, 36], [lon, 35]]] });
const tornado = (id: string, sent: number, lon: number) =>
  ({ id, event: "Tornado Warning", tags: [], rank: 90, geometry: box(lon), sent: at(sent), expires: at(30), ends: at(30), vtec: "/O.NEW.KOUN.TO.W.0001.000000T0000Z-000000T0000Z/" }) as unknown as WeatherAlert;

let country: { alerts: WeatherAlert[]; listChanged: string };
let here: WeatherAlert[];
let map: { alerts: WeatherAlert[]; failed: string[]; kept?: object } | undefined;
const nothing = { data: undefined, isError: false, dataUpdatedAt: 0, waiting: false };
vi.mock("./queries", () => ({
  useNationalAlerts: () => ({ ...nothing, data: country, dataUpdatedAt: NOW }),
  useKnownAlerts: () => ({ here, latest: null }),
  useLocalAlerts: () => nothing,
  useHazards: () => ({ ...nothing, sources: [], data: map }),
}));
vi.mock("./radar-queries", () => ({ useArchivedAlerts: () => nothing, useSpotterWarnings: () => nothing }));
vi.mock("./use-now", () => ({ useNow: () => NOW }));

function drawn(): string[] {
  let ids: string[] = [];
  const Map = () => {
    ids = useMapAlerts().all.map((a) => a.id);
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Map)));
  return ids;
}

describe("the warnings on the map, when the place's own list has one the country's list doesn't", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("has a warning once that both lists have, the archive's under an id of its own", () => {
    country = { alerts: [tornado("iem-1", -10, -98)], listChanged: at(-5) };
    here = [tornado("urn:1", -2, -98)];
    expect(drawn()).toEqual(["urn:1"]);
  });

  it("has last year's and this year's of the same number beside each other", () => {
    country = { alerts: [tornado("iem-1", -30, -94)], listChanged: at(-5) };
    here = [tornado("urn:1", -2, -98)];
    expect(drawn()).toEqual(["iem-1", "urn:1"]);
  });

  it("takes a storm's area off the map as soon as the country's list says it's over, also while the map's own service is silent", () => {
    const was = useAppStore.getInitialState().radar;
    Object.assign(useAppStore.getInitialState(), { radar: { ...was, showWarnings: true, alertKinds: ["warning"] } });
    const other = { ...tornado("urn:2", -30, -90), vtec: undefined };
    const winter = { ...tornado("urn:3", -30, -90), event: "Winter Storm Warning", vtec: undefined };
    const late = { ...tornado("urn:4", -2, -80), vtec: undefined };
    here = [];
    country = { alerts: [tornado("urn:1", -20, -98)], listChanged: at(-5) };
    map = { alerts: [tornado("urn:1", -20, -98), other, winter, late].map((a) => ({ ...a, source: "nws" as const })), failed: ["nws"], kept: { nws: NOW - 5 * 60_000 } };
    // What isn't on that list by its nature stays, and what was sent after it was made.
    expect(drawn().sort()).toEqual(["urn:1", "urn:3", "urn:4"]);
    // By one that has a message nobody could read, nothing is taken for over.
    country = { ...country, unread: 1 } as typeof country;
    expect(drawn()).toContain("urn:2");
    map = undefined;
    Object.assign(useAppStore.getInitialState(), { radar: was });
  });
});
