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
/** What only our server's copy of the country's list has for the place. */
let early: WeatherAlert[] | undefined;
let map: { alerts: WeatherAlert[]; failed: string[]; kept?: object } | undefined;
/** When the place's list was asked for, in minutes from now; the country's was asked for now. */
let asked: number | null = null;
const nothing = { data: undefined, isError: false, dataUpdatedAt: 0, waiting: false };
vi.mock("./queries", () => ({
  useNationalAlerts: () => ({ ...nothing, data: country, dataUpdatedAt: NOW }),
  useKnownAlerts: () => ({ here, latest: asked == null ? undefined : { at: NOW + asked * 60_000 } }),
  useLocalAlerts: () => nothing,
  useEarlyWarnings: () => early,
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
  afterEach(() => {
    asked = null;
    vi.useRealTimers();
  });

  it("has a warning once that both lists have, the archive's under an id of its own", () => {
    country = { alerts: [tornado("iem-1", -10, -98)], listChanged: at(-5) };
    here = [tornado("urn:1", -2, -98)];
    expect(drawn()).toEqual(["urn:1"]);
  });

  it("has the one that leads the page while only our server knows of it, and once when the place's own list has it too", () => {
    country = { alerts: [], listChanged: at(-5) };
    here = [];
    early = [tornado("urn:1", -1, -98)];
    expect(drawn()).toEqual(["urn:1"]);
    here = [tornado("urn:1", -1, -98)];
    expect(drawn()).toEqual(["urn:1"]);
    early = undefined;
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

  const extended = (id: string, sent: number, replaces: string) => ({ ...tornado(id, sent, -98), references: [replaces] });

  it("draws one that has just arrived, also when the country's list was made after it, or asked for a moment later, and lacks it", () => {
    country = { alerts: [], listChanged: at(0) };
    here = [tornado("urn:1", -1, -98)];
    for (asked of [0, -0.7, -1.5]) expect(drawn(), String(asked)).toEqual(["urn:1"]);
  });

  it("draws the later of two versions, whichever list has it", () => {
    asked = 0;
    country = { alerts: [tornado("urn:1", -20, -98)], listChanged: at(0) };
    here = [extended("urn:2", -1, "urn:1")];
    expect(drawn()).toEqual(["urn:2"]);
    asked = -0.7;
    country = { alerts: [extended("urn:2", -1, "urn:1")], listChanged: at(0) };
    here = [tornado("urn:1", -20, -98)];
    expect(drawn()).toEqual(["urn:2"]);
  });

  it("takes a cancelled one away with the place's next answer, or when the place's is much older than the country's", () => {
    country = { alerts: [], listChanged: at(0) };
    asked = 0;
    here = [];
    expect(drawn()).toEqual([]);
    asked = -10;
    here = [tornado("urn:1", -20, -98)];
    expect(drawn()).toEqual([]);
  });

  it("keeps to each place: another's stays the country's to tell", () => {
    asked = 0;
    const [norman, tulsa] = [tornado("urn:1", -1, -98), { ...tornado("urn:2", -1, -96), vtec: "/O.NEW.KTSA.TO.W.0001.000000T0000Z-000000T0000Z/" }];
    country = { alerts: [tulsa], listChanged: at(0) };
    here = [norman];
    expect(drawn()).toEqual(["urn:2", "urn:1"]);
    // On to the other place: the country's list has been asked again by then.
    country = { alerts: [tulsa, norman], listChanged: at(1) };
    here = [tulsa];
    expect(drawn()).toEqual(["urn:2", "urn:1"]);
  });
});
