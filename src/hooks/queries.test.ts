import { environmentManager, focusManager, onlineManager, QueryClient, QueryClientProvider, QueryObserver, type QueryObserverOptions } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRadarData, type RadarData } from "@/components/radar/use-radar-data";
import { getJson, HttpError } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { newestHazards, sameHazards, withOthers } from "@/lib/alerts";
import { setClock } from "@/lib/feeds/true-time";
import { isAnswered } from "@/lib/opening";
import { destination, geometryContains, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { MODE_IDS, type ModeId } from "@/modes/registry";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { keepLocal, knownAlerts, qk, useAlertsHere, useLocalAlerts, useNationalAlerts } from "./queries";
import { onNewAlert } from "./new-alerts";
import { useAlertText } from "./later-queries";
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

interface Answer extends Pick<AlertsResponse, "partial" | "othersAt" | "elsewhere" | "old"> {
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
  for (const { asked, alerts, min = 0, ...more } of answers) {
    const updatedAt = NOW - min * 60_000;
    client.setQueryData<AlertsResponse>(asked ? qk.localAlerts(asked) : qk.nationalAlerts, { alerts, updated: new Date(updatedAt).toISOString(), ...more }, { updatedAt });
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

describe("a place whose own list couldn't be had", () => {
  const only = "Tornado, thunderstorm and flash flood warnings only";

  it("never reads as one without warnings, on any page", () => {
    const { model, radar } = at(EDGE, { asked: null, alerts: [] }, { asked: EDGE, alerts: [], partial: true });
    expect(model.opening).toMatchObject({ kind: "partial", calm: false, noWarnings: null, notice: { about: "partial", title: only } });
    expect(radar.alerts).toMatchObject({ partial: true, warningsFailed: false });
    expect(at(EDGE, { asked: null, alerts: [] }, { asked: EDGE, alerts: [] }).model.opening).toMatchObject({ kind: "quiet", notice: null });
  });

  it("has what was kept for a place nearby only while its warning lasts, and never as if this one had been asked for", () => {
    setClock(0, true);
    const kept = (ends: number) => at(EDGE, { asked: EDGE, alerts: [alert({ ends: new Date(NOW + ends * 60_000).toISOString() })], min: 3, partial: true, elsewhere: true, old: 1 });
    const on = kept(10).model.opening;
    expect(on.warning).not.toBeNull();
    expect(on.notice).toMatchObject({ about: "partial", title: "This was asked for a place nearby", detail: "There may be other warnings here." });
    const over = kept(-1);
    setClock(0, false);
    expect(over.model.opening).toMatchObject({ kind: "unknown", warning: null, noWarnings: null, notice: { title: "We can't check warnings right now" } });
    expect(over.radar.alerts.warningsFailed).toBe(true);
    expect(JSON.stringify([on, over.model.opening])).not.toContain(only);
  });

  it("still leads with a warning that holds it, and says what may be missing beside it", () => {
    const { model } = at(EDGE, { asked: EDGE, alerts: [alert({})], partial: true });
    expect(model.opening.warning).not.toBeNull();
    expect(model.opening.notice).toMatchObject({ about: "partial" });
  });

  it("doesn't take back a watch another spot was just told of, but does take back a warning that's over", () => {
    const step = { lat: EDGE.lat - 0.001, lon: EDGE.lon };
    expect(ids(at(EDGE, { asked: EDGE, alerts: [alert({}), WATCH], min: 1 }, { asked: step, alerts: [], partial: true }))).toEqual(["watch"]);
  });

  it("knows the watch it was told of a few steps back, also where only its own list is asked for (the Windows tray)", () => {
    const step = { lat: EDGE.lat - 0.001, lon: EDGE.lon };
    const told = { ...WATCH, id: "told" };
    const client = new QueryClient();
    const put = (asked: LatLon, min: number, data: Partial<AlertsResponse>) => client.setQueryData<AlertsResponse>(qk.localAlerts(asked), { alerts: [], updated: "", ...data }, { updatedAt: NOW - min * 60_000 });
    const here = () => knownAlerts(client, step).here.map((a) => a.id);
    const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
    put(EDGE, 1, { alerts: [alert({}), told], listChanged: at(2) });
    // The stand-in is newer: the flash flood warning is over, of the watch it says nothing.
    put(step, 0, { partial: true, listChanged: at(1) });
    expect(here()).toEqual(["told"]);
    // It got here later and is older all the same: it takes nothing back.
    put(step, 0, { partial: true, listChanged: at(4) });
    expect(here().sort()).toEqual(["flood", "told"]);
    // The spot's own whole list says what there is.
    put(step, 0, { listChanged: at(1) });
    expect(here()).toEqual([]);
  });

  it("doesn't bring back what a newer list a few steps back no longer had, nor what an update replaced, but shows one sent since", () => {
    const step = { lat: EDGE.lat - 0.001, lon: EDGE.lon };
    const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
    /** Told at the edge a minute ago, by a list that changed 2 minutes ago; then the stand-in, from 4 minutes ago. */
    const here = (told: WeatherAlert[], standIn: WeatherAlert[]) => {
      const client = new QueryClient();
      const put = (asked: LatLon, min: number, data: Partial<AlertsResponse>) => client.setQueryData<AlertsResponse>(qk.localAlerts(asked), { alerts: [], updated: "", ...data }, { updatedAt: NOW - min * 60_000 });
      put(EDGE, 1, { alerts: told, listChanged: at(2) });
      put(step, 0, { alerts: standIn, partial: true, listChanged: at(4) });
      return knownAlerts(client, step).here.map((a) => a.id);
    };
    const old = alert({ sent: at(30) });
    expect(here([], [old])).toEqual([]);
    expect(here([alert({ id: "update", sent: at(3), references: ["flood"] })], [old])).toEqual(["update"]);
    // The weather service's servers don't always agree on when: no list knows of what was sent after it changed.
    expect(here([], [alert({ sent: at(1) })])).toEqual(["flood"]);
  });

  it("keeps the watches and county-wide warnings of its last own list until they end, however long only the stand-in comes", () => {
    const full: AlertsResponse = { alerts: [alert({}), WATCH], updated: "" };
    const partial: AlertsResponse = { alerts: [], updated: "", partial: true };
    let shown = full;
    for (let min = 1; min <= 90; min++) {
      shown = withOthers(partial, { data: shown, dataUpdatedAt: NOW + (min - 1) * 60_000 });
      expect(shown.alerts.map((a) => a.id), `${min} min`).toEqual(["watch"]);
      expect(shown.othersAt).toBe(NOW);
    }
    expect(withOthers(full, { data: shown, dataUpdatedAt: NOW })).toBe(full);
    const abroad: AlertsResponse = { alerts: [], updated: "", covered: false };
    expect(withOthers(partial, { data: abroad, dataUpdatedAt: NOW })).toBe(abroad);
  });

  it("says since when it hasn't heard of a county-wide warning that only our map had", () => {
    let shown: AlertsResponse = { alerts: [WATCH], updated: "", partial: true };
    for (let min = 1; min <= 45; min++) shown = withOthers({ alerts: [], updated: "", partial: true }, { data: shown, dataUpdatedAt: NOW + (min - 1) * 60_000 });
    expect([shown.alerts.map((a) => a.id), shown.othersAt]).toEqual([["watch"], NOW]);
  });

  it("goes by the weather service's map when our server has them from there, and says from when that is", () => {
    const iso = (min: number) => new Date(NOW + min * 60_000).toISOString();
    const wind = alert({ id: "wind", event: "High Wind Warning", geometry: null });
    const map = (min: number, ...alerts: WeatherAlert[]): AlertsResponse => ({ alerts, updated: "", partial: true, othersUpdated: iso(min) });
    const ids = (r: AlertsResponse) => [r.alerts.map((a) => a.id).sort(), r.othersAt];
    // Somebody who just opened the page.
    let shown = withOthers(map(-10, wind), undefined);
    expect(ids(shown)).toEqual([["wind"], NOW - 10 * 60_000]);
    // Two statements of one kind without numbers are two, when the map has both.
    const [first, second] = [alert({ id: "fire 1", event: "Fire Warning", geometry: null, sent: iso(-20) }), alert({ id: "fire 2", event: "Fire Warning", geometry: null, sent: iso(-10) })];
    expect(ids(withOthers(map(-5, first, second), { data: { alerts: [first], updated: "" }, dataUpdatedAt: NOW - 12 * 60_000 }))[0]).toEqual(["fire 1", "fire 2"]);
    // The map got newer ones: an update has another id, and what isn't there again stays, with the time it was told.
    shown = withOthers(map(5, { ...wind, id: "wind 2", sent: iso(4) }), { data: { ...shown, alerts: [wind, WATCH] }, dataUpdatedAt: NOW });
    expect(ids(shown)).toEqual([["watch", "wind 2"], NOW - 10 * 60_000]);
    // A page that was open before: its own last list was newer than the map.
    shown = withOthers(map(-10, wind), { data: { alerts: [wind, WATCH], updated: "" }, dataUpdatedAt: NOW });
    expect(ids(shown)).toEqual([["watch", "wind"], NOW]);
    // Of two rivers in flood it has the one: the other isn't over for that, by their numbers.
    const river = (n: number) => alert({ id: `river ${n}`, event: "Flood Warning", geometry: null, vtec: `/O.CON.KBOX.FL.W.000${n}.000000T0000Z-000000T0000Z/` });
    expect(ids(withOthers(map(5, { ...river(2), id: "river 2, later", sent: iso(4) }), { data: { alerts: [river(1), river(2)], updated: "" }, dataUpdatedAt: NOW }))[0]).toEqual(["river 1", "river 2, later"]);
    // And with nothing left from before it's the map's time.
    expect(ids(withOthers(map(20, wind), { data: { alerts: [wind], updated: "" }, dataUpdatedAt: NOW }))).toEqual([["wind"], NOW + 20 * 60_000]);
  });

  it("is never told less by that map, which can stand still for hours, than it knew", () => {
    const iso = (min: number) => new Date(NOW + min * 60_000).toISOString();
    const county = (id: string, event: string, number: string, sent: number, ends: number) =>
      alert({ id, event, geometry: null, sent: iso(sent), expires: iso(ends), ends: iso(ends), vtec: `/O.CON.KBOX.${number}.000000T0000Z-000000T0000Z/` });
    const [wind, watch] = [county("wind", "High Wind Warning", "HW.W.0009", -400, 300), county("watch", "Coastal Flood Watch", "CF.A.0006", -400, 400)];
    const map = (min: number, ...alerts: WeatherAlert[]): AlertsResponse => ({ alerts, updated: "", partial: true, othersUpdated: iso(min) });
    const own = (...alerts: WeatherAlert[]) => ({ data: { alerts, updated: "" }, dataUpdatedAt: NOW });
    const ids = (r: AlertsResponse) => [r.alerts.map((a) => a.id).sort(), r.othersAt];
    // Its own list no longer had the watch: a map from before doesn't bring it back, nor the message before an update.
    expect(ids(withOthers(map(-12, wind, watch), own(wind)))).toEqual([["wind"], NOW]);
    expect(ids(withOthers(map(-12, wind), own(county("longer", "High Wind Warning", "HW.W.0009", -5, 390))))).toEqual([["longer"], NOW]);
    // Extended a minute before the list, and the map of a minute after it hasn't got that yet.
    expect(ids(withOthers(map(1, wind), own(county("longer", "High Wind Warning", "HW.W.0009", -1, 390))))[0]).toEqual(["longer"]);
    // Nor does a newer map that hasn't heard of it bring back what the last own list no longer had; what was sent since is added.
    let shown = withOthers(map(3, wind, watch, county("new", "Flood Watch", "FA.A.0003", 2, 500)), own(wind));
    expect(ids(shown)[0]).toEqual(["new", "wind"]);
    shown = withOthers(map(12, wind, watch), { data: shown, dataUpdatedAt: NOW + 3 * 60_000 });
    expect(ids(shown)[0]).toEqual(["new", "wind"]);
    // The full text it has stays, also where the map has the same alert, which comes without.
    expect(withOthers(map(5, { ...wind, description: "" }), own({ ...wind, description: "West winds 30 to 40 mph." })).alerts[0]!.description).toBe("West winds 30 to 40 mph.");

    // A few steps away: a warning that the map hasn't got, or has no outline for, isn't over; one it has a later message of is told once.
    const client = new QueryClient();
    const step = { lat: DEFAULT_LOCATION.lat + 0.001, lon: DEFAULT_LOCATION.lon };
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [wind, watch], updated: iso(-20) }, { updatedAt: NOW - 20 * 60_000 });
    let there: AlertsResponse | undefined;
    for (const [min, answer] of [[0, map(-12, watch)], [1, map(-12, watch)], [2, { ...map(0, watch), othersUpdated: undefined }], [3, map(3, county("watch 2", "Coastal Flood Watch", "CF.A.0006", 2, 400))]] as const) {
      there = withOthers(answer, there && { data: there, dataUpdatedAt: NOW + (min - 1) * 60_000 });
      client.setQueryData(qk.localAlerts(step), there, { updatedAt: NOW + min * 60_000 });
      expect(knownAlerts(client, step).here.map((a) => a.id).sort(), `${min} min`).toEqual([min === 3 ? "watch 2" : "watch", "wind"]);
    }
    // Its own last list came after that of the place next door, and no longer had the watch.
    there = withOthers(map(6, wind), { data: { alerts: [wind], updated: "" }, dataUpdatedAt: NOW + 4 * 60_000 });
    client.setQueryData(qk.localAlerts(step), there, { updatedAt: NOW + 6 * 60_000 });
    expect(knownAlerts(client, step).here.map((a) => a.id)).toEqual(["wind"]);
  });

  it("still leads with a hurricane warning told long ago, and says when that was checked, also after a move", () => {
    const hurricane = alert({ id: "hurricane", event: "Hurricane Warning", severity: "Extreme", rank: 88, geometry: null, expires: "2026-12-24T20:00:00-05:00", ends: "2026-12-24T20:00:00-05:00" });
    const minutes = (min: number) => NOW - min * 60_000;
    const soon = at(EDGE, { asked: EDGE, alerts: [hurricane], partial: true, othersAt: minutes(5) }).model.opening;
    expect([soon.warning?.alert.id, soon.stale]).toEqual(["hurricane", null]);
    const { model, radar } = at(EDGE, { asked: EDGE, alerts: [hurricane], partial: true, othersAt: minutes(45) });
    expect(model.opening.warning?.alert.id).toBe("hurricane");
    expect(model.opening.stale).toMatch(/^Last checked .*, 45 min ago\. There may be a newer warning we can't see\.$/);
    expect(radar.alerts.ranked.map((r) => r.alert.id)).toEqual(["hurricane"]);
    // What isn't in a list like that may still be in effect: nothing says "no longer listed".
    expect(isAnswered(model.opening)).toBe(false);
    expect(isAnswered(at(EDGE, { asked: EDGE, alerts: [alert({})], partial: true }).model.opening)).toBe(false);
    // A few steps on, 45 minutes later: told at the last spot, the new one has only the stand-in.
    const moved = at({ lat: EDGE.lat - 0.001, lon: EDGE.lon }, { asked: EDGE, alerts: [hurricane], min: 45 }, { asked: { lat: EDGE.lat - 0.001, lon: EDGE.lon }, alerts: [], partial: true }).model.opening;
    expect([moved.warning?.alert.id, moved.stale]).toEqual(["hurricane", expect.stringContaining("45 min ago")]);
  });

  it("doesn't bring back a county's warning its own list no longer had, nor an old storm warning from another spot", () => {
    const later = { expires: "2026-12-24T20:00:00-05:00", ends: "2026-12-24T20:00:00-05:00" };
    const river = alert({ id: "river", event: "Flood Warning", ...later });
    const step = { lat: EDGE.lat - 0.02, lon: EDGE.lon };
    const minutes = (min: number) => NOW - min * 60_000;
    // Told at the edge; the next spot's own list didn't have it 10 minutes later, and then only the stand-in came.
    expect(ids(at(step, { asked: EDGE, alerts: [river], min: 25 }, { asked: step, alerts: [], partial: true, othersAt: minutes(15) }))).toEqual([]);
    expect(ids(at(step, { asked: EDGE, alerts: [river], min: 25 }, { asked: step, alerts: [], partial: true }))).toEqual(["river"]);
    const away = { lat: 33, lon: -85.5 };
    const client = new QueryClient();
    client.setQueryData<AlertsResponse>(qk.localAlerts(EDGE), { alerts: [alert(later)], updated: "" }, { updatedAt: minutes(40) });
    client.setQueryData<AlertsResponse>(qk.localAlerts(away), { alerts: [], updated: "", partial: true }, { updatedAt: NOW });
    expect(knownAlerts(client, away)).toMatchObject({ here: [], around: [] });
  });

  it("says when the watches beside a storm warning were last checked", () => {
    const { opening } = at(EDGE, { asked: EDGE, alerts: [alert({}), WATCH], partial: true, othersAt: NOW - 20 * 60_000 }).model;
    expect(opening.stale).toBeNull();
    expect(opening.notice).toMatchObject({ about: "partial", title: "Some county-wide alerts may be missing", detail: expect.stringMatching(/^Watches may be missing too\. Last checked .*, 20 min ago\.$/) as string });
  });
});

describe("an older list from our server", () => {
  /** A page that asks for them. */
  function page(scope: "local" | "national") {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    useAppStore.getInitialState().location = { ...EDGE, name: "Here", source: "gps" };
    const client = new QueryClient();
    const Page = () => {
      useLocalAlerts();
      useNationalAlerts(true);
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    const [query] = client.getQueryCache().findAll({ queryKey: ["alerts", scope] });
    return {
      client,
      ask: () => client.fetchQuery({ ...(query!.options as Parameters<typeof client.fetchQuery>[0]), staleTime: 0 }) as Promise<AlertsResponse>,
      has: () => (query!.state.data as AlertsResponse).alerts.map((a) => a.id),
    };
  }
  /** What a page shows that asks again and again: `answers` arrive one after the other, 80 seconds apart. */
  async function shown(scope: "local" | "national", answers: Partial<AlertsResponse>[]): Promise<{ ids: string[]; old?: number }[]> {
    const { ask } = page(scope);
    const out = [];
    for (const answer of answers) {
      vi.mocked(getJson).mockImplementationOnce(async () => ({ updated: new Date(Date.now()).toISOString(), ...answer }) as never);
      const data = await ask();
      out.push({ ids: data.alerts.map((a) => a.id), ...(data.old && { old: data.old }) });
      vi.setSystemTime(Date.now() + 80_000);
    }
    return out;
  }
  const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
  const [none, warned] = [{ alerts: [], listChanged: at(-3) }, { alerts: [alert({})], listChanged: at(-1) }];

  it.each(["local", "national"] as const)("never takes away a warning the weather service itself just gave (%s)", async (scope) => {
    // Our server has its list from before the warning; the page got the warning; then it's refused and asks our server.
    expect(await shown(scope, [warned, none, none])).toEqual([{ ids: ["flood"] }, { ids: ["flood"], old: 80 }, { ids: ["flood"], old: 160 }]);
    // Our server has asked anew by then, and the page goes by that.
    expect(await shown(scope, [warned, none, { ...warned, listChanged: at(2) }])).toEqual([{ ids: ["flood"] }, { ids: ["flood"], old: 80 }, { ids: ["flood"] }]);
  });

  it.each(["local", "national"] as const)("is told from a newer one, by which a warning that's over goes at once (%s)", async (scope) => {
    expect(await shown(scope, [warned, { alerts: [], listChanged: at(1) }])).toEqual([{ ids: ["flood"] }, { ids: [] }]);
    // Nothing changed since: the same list again.
    expect(await shown(scope, [warned, warned])).toEqual([{ ids: ["flood"] }, { ids: ["flood"] }]);
  });

  it.each(["local", "national"] as const)("that came first gives way as soon as the weather service's own is here, and a newer one of ours doesn't (%s)", async (scope) => {
    /** Our server answers for the weather service, which still says something after it. */
    async function both(ours: Partial<AlertsResponse>, late: Partial<AlertsResponse>) {
      let handOver = () => {};
      const { ask, has } = page(scope);
      vi.mocked(getJson).mockImplementationOnce((async (_: string, { helpings }: { helpings: { part: (a: object) => void } }) => {
        handOver = () => helpings.part({ updated: "", ...late });
        return { updated: "", ...ours };
      }) as never);
      await ask();
      const first = has();
      handOver();
      return [first, has()];
    }
    expect(await both(none, warned)).toEqual([[], ["flood"]]);
    // Cancelled between the two.
    expect(await both(warned, { alerts: [], listChanged: at(1) })).toEqual([["flood"], []]);
    // The weather service's servers don't always agree: an older one of its own.
    expect(await both(warned, none)).toEqual([["flood"], ["flood"]]);
  });

  it.each([true, false])("of a place left meanwhile, coming late, isn't kept over the warnings of the one that's open now (which has some: %s)", async (answered) => {
    const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" as const };
    let handOver = () => {};
    const { ask, has, client } = page("local");
    vi.mocked(getJson).mockImplementationOnce((async (_: string, { helpings }: { helpings: { part: (a: object) => void } }) => {
      handOver = () => helpings.part({ updated: "", ...warned });
      return { updated: "", ...none };
    }) as never);
    await ask();
    const localStorage: Record<string, string> = {};
    vi.stubGlobal("window", { localStorage });
    try {
      useAppStore.setState({ location: TULSA, hydrated: true });
      if (answered) keepLocal(client, TULSA)(client.setQueryData<AlertsResponse>(qk.localAlerts(TULSA), { updated: "", ...warned })!);
      handOver();
      // The place itself has it, should somebody go back.
      expect(has()).toEqual(["flood"]);
      // Until the open one has an answer, the last that came is all there is.
      expect((JSON.parse(localStorage["stormcentral:warnings"]!) as { key: string }).key).toBe(`${qk.localAlerts(answered ? TULSA : EDGE)}`);
    } finally {
      vi.unstubAllGlobals();
      useAppStore.setState(useAppStore.getInitialState());
    }
  });

  it.each([undefined, "", "yesterday"])("can't be told when a list doesn't say when it changed (%s): the last answer counts", async (listChanged) => {
    expect(await shown("local", [warned, { alerts: [], listChanged }])).toEqual([{ ids: ["flood"] }, { ids: [] }]);
    expect(await shown("local", [{ ...warned, listChanged }, none])).toEqual([{ ids: ["flood"] }, { ids: [] }]);
  });

  it.each(["local", "national"] as const)("shows a warning sent since, also in a list that says it changed earlier (%s)", async (scope) => {
    const later = alert({ id: "new", sent: at(1) });
    // One without anything new doesn't bring back what is over...
    expect(await shown(scope, [{ ...none, listChanged: at(0) }, warned])).toEqual([{ ids: [] }, { ids: [], old: 80 }]);
    // ...and one with a new warning shows it at once.
    expect(await shown(scope, [{ ...none, listChanged: at(0) }, { alerts: [later], listChanged: at(-1) }])).toEqual([{ ids: [] }, { ids: ["new"] }]);
  });

  it("isn't taken either when it's the national one standing in for the place's", async () => {
    expect(await shown("local", [warned, { ...none, partial: true }, { ...none, listChanged: at(1), partial: true }])).toEqual([{ ids: ["flood"] }, { ids: ["flood"], old: 80 }, { ids: [] }]);
  });

  it("doesn't hold a page to its own list for longer than five minutes", async () => {
    expect((await shown("local", [warned, none, none, none, none])).map((s) => s.ids.length)).toEqual([1, 1, 1, 1, 0]);
  });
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
    shown(() => useAlertsHere());
    await client.fetchQuery(client.getQueryCache().getAll()[0]!.options as Parameters<typeof client.fetchQuery>[0]);
    client.clear();
    useAppStore.getInitialState().location = { ...destination(EDGE, 200, 30), name: "Here", source: "gps" };
    expect(shown(() => useAlertsHere())).toEqual(["flood"]);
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

describe("back at a spot that was asked for before the one 145 meters on", () => {
  const next = destination(EDGE, 200, 0.145);
  const noNetwork = () => {
    onlineManager.setOnline(false);
    useAppStore.getInitialState().hydrated = true;
  };
  afterEach(() => {
    onlineManager.setOnline(true);
    useAppStore.getInitialState().hydrated = false;
  });

  it("a warning issued since stays, with and without a network, and nothing says there are none", () => {
    const before = { asked: EDGE, alerts: [], min: 6 };
    for (const network of [() => {}, noNetwork]) {
      network();
      expect(ids(at(EDGE, before, { asked: next, alerts: [alert({}), WATCH], min: 1 }))).toEqual(["flood", "watch"]);
      const { model } = at(EDGE, before, { asked: next, alerts: [alert({ ...WATCH, event: "Winter Storm Warning" })], min: 1 });
      expect(model.opening).toMatchObject({ rows: [{ name: "Winter Storm Warning" }], noWarnings: null });
    }
    // Three kilometers on it's the drawn one that holds both. The other may be the next county's.
    expect(ids(at(EDGE, before, { asked: destination(EDGE, 200, 3), alerts: [alert({}), WATCH], min: 1 }))).toEqual(["flood"]);
  });

  it("one that's over since doesn't come back, and it isn't said that there are none: only its own answer can", () => {
    const before = { asked: EDGE, alerts: [alert({}), WATCH], min: 3 };
    const { model, radar } = at(EDGE, before, { asked: next, alerts: [WATCH], min: 1 });
    expect(model.opening).toMatchObject({ kind: "checking", rows: [{ name: "Tornado Watch" }], notice: { detail: expect.stringMatching(/^Last checked .*3 min ago\.$/) }, noWarnings: null });
    expect(radar.alerts).toMatchObject({ ranked: [{ alert: { id: "watch" } }], warningsLoading: true });
    // Nor from a national list that a look at Radar left behind.
    expect(at(EDGE, { ...before, asked: null, min: 4 }, before, { asked: next, alerts: [WATCH], min: 1 }).model.opening).toMatchObject({ kind: "checking", alerts: [{ id: "watch" }] });
    noNetwork();
    const offline = at(EDGE, { ...before, alerts: [alert({})] }, { asked: next, alerts: [], min: 1 });
    expect(offline.model.opening).toMatchObject({ kind: "unknown", alerts: [], notice: { title: "We can't check warnings right now" }, noWarnings: null });
    expect(offline.radar.alerts.warningsFailed).toBe(true);
  });

  it("one stays that the other spot may only not have because it's over the edge or the county line, or farther off", () => {
    const before = { asked: EDGE, alerts: [alert({}), WATCH], min: 3 };
    expect(ids(at(EDGE, before, { asked: next, alerts: [alert({})], min: 1 }))).toEqual(["flood", "watch"]);
    // A hundred meters north, over the drawn edge.
    const inside = { lat: 31.1995, lon: -85.54 };
    const outside = { lat: 31.2005, lon: -85.54 };
    expect([geometryContains(FLOOD, inside), geometryContains(FLOOD, outside)]).toEqual([true, false]);
    expect(ids(at(inside, { ...before, asked: inside }, { asked: outside, alerts: [], min: 1 }))).toEqual(["flood", "watch"]);
    // An update can have left out this one alone.
    expect(ids(at(EDGE, before, { asked: destination(EDGE, 200, 3), alerts: [], min: 1 }))).toEqual(["flood", "watch"]);
    // Unless it names the update.
    expect(ids(at(EDGE, before, { asked: destination(EDGE, 200, 3), alerts: [alert({ id: "update", geometry: { type: "Polygon", coordinates: [[[-85.6, 31.18], [-85.5, 31.18], [-85.5, 31.1], [-85.6, 31.1], [-85.6, 31.18]]] }, references: ["flood"] })], min: 1 }))).toEqual(["watch"]);
  });

  it("its own answer counts alone again once it's the newest", () => {
    const { model } = at(EDGE, { asked: next, alerts: [alert({}), WATCH], min: 2 }, { asked: EDGE, alerts: [] });
    expect(model.opening).toMatchObject({ kind: "quiet", alerts: [], noWarnings: {} });
  });
});

describe("a warning that is over", () => {
  it("doesn't come back from a national list older than the place's own answer", () => {
    const own = { asked: EDGE, alerts: [] };
    expect(at(EDGE, { asked: null, alerts: [alert({})], min: 6 }, own).model.opening).toMatchObject({ kind: "quiet", alerts: [], noWarnings: {} });
    // A list that's being kept up to date is as good as the answer: it may have the warning first.
    expect(at(EDGE, { asked: null, alerts: [alert({})], min: 1 }, own).model.opening.alerts.map((a) => a.id)).toEqual(["flood"]);
  });

  it("isn't in the radar's list any more once the national one has its update", () => {
    const north: PolygonalGeometry = { type: "Polygon", coordinates: [[[-85.7, 31.5], [-85.5, 31.5], [-85.5, 31.3], [-85.7, 31.3], [-85.7, 31.5]]] };
    const update: Answer = { asked: null, alerts: [alert({ id: "update", geometry: north, references: ["flood"] })] };
    const inside = (r: RadarData) => r.alerts.ranked.filter((x) => x.inside).map((x) => x.alert.id);
    expect(inside(at(EDGE, { asked: EDGE, alerts: [alert({}), WATCH], min: 1 }, update).radar)).toEqual(["watch"]);
    expect(inside(at(destination(EDGE, 200, 2.3), { asked: EDGE, alerts: [alert({})], min: 1 }, update).radar)).toEqual([]);
  });
});

/** Runs what a page asks for as a browser does, from `NOW` on; how often it asked in the minutes that follow. */
async function asked(use: () => unknown, answer: unknown, minutes: number, mode: ModeId = "daily"): Promise<number> {
  vi.stubGlobal("window", {});
  environmentManager.setIsServer(() => false);
  vi.useFakeTimers({ now: NOW });
  Object.assign(useAppStore.getInitialState(), { hydrated: true, mode, location: { ...EDGE, name: "Here", source: "gps" } });
  vi.mocked(getJson).mockClear().mockImplementation(async () => answer as never);
  const client = new QueryClient();
  const Page = () => {
    use();
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  const [query] = client.getQueryCache().getAll();
  const stop = new QueryObserver(client, query!.options as QueryObserverOptions).subscribe(() => {});
  await vi.advanceTimersByTimeAsync(minutes * 60_000 + 1000);
  const n = vi.mocked(getJson).mock.calls.length;
  stop();
  client.clear();
  return n;
}

describe("what the notifications hear of the page's own check", () => {
  it("is each alert it just got, at once, and nothing when it says the same again, or loads a place for the first time", async () => {
    const client = new QueryClient();
    const tell = vi.fn();
    const answers = async (place: LatLon, ...alerts: WeatherAlert[]) => {
      await client.fetchQuery({ queryKey: qk.localAlerts(place), queryFn: () => ({ alerts, updated: "" }), staleTime: 0 });
      return tell.mock.calls.length;
    };
    await answers(EDGE);
    const stop = onNewAlert(client, tell);
    expect(await answers(EDGE)).toBe(0);
    expect(await answers(EDGE, alert({}))).toBe(1);
    expect(await answers(EDGE, alert({}))).toBe(1);
    expect(await answers(EDGE, alert({ id: "update", references: ["flood"] }))).toBe(2);
    expect(await answers(EDGE)).toBe(2);
    // The checks run anyway when the app opens and when the place changes.
    expect(await answers(destination(EDGE, 200, 30), alert({}))).toBe(2);
    stop();
    expect(await answers(EDGE, alert({}))).toBe(2);
  });
});

describe("what the notifications hear, too:", () => {
  const list = (...alerts: WeatherAlert[]) => ({ alerts, updated: "" });
  it("a new one that is put there before the page has asked a second time (ask-sooner)", () => {
    const client = new QueryClient();
    const tell = vi.fn();
    client.setQueryData(qk.localAlerts(EDGE), list());
    const stop = onNewAlert(client, tell);
    client.setQueryData(qk.localAlerts(EDGE), list(alert({})));
    client.setQueryData(qk.localAlerts(EDGE), list(alert({})));
    expect(tell).toHaveBeenCalledOnce();
    stop();
  });
  it("one for one's own town while another is on the screen, once", async () => {
    const client = new QueryClient();
    const tell = vi.fn();
    const stop = onNewAlert(client, tell);
    const answer = (...alerts: WeatherAlert[]) => client.fetchQuery({ queryKey: ["own-warning", 35, -97], queryFn: () => list(...alerts), staleTime: 0 });
    await answer();
    expect(tell).not.toHaveBeenCalled();
    await answer(alert({}));
    await answer(alert({}));
    expect(tell).toHaveBeenCalledOnce();
    stop();
  });
});

describe("what the page asks for again by itself", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    environmentManager.setIsServer(() => true);
    Object.assign(useAppStore.getInitialState(), { hydrated: false, mode: "daily" });
    vi.mocked(getJson).mockReset().mockImplementation(async () => ({ alerts: [], updated: "" }) as never);
  });
  const answer = (...alerts: WeatherAlert[]) => ({ alerts, updated: "" });

  it("is the place's warnings, every minute on every page: one can come or be cancelled any moment", async () => {
    for (const mode of MODE_IDS) expect([mode, await asked(useLocalAlerts, answer(), 4, mode)]).toEqual([mode, 5]);
  });

  it("is the place's warnings also while the desktop app's window is out of sight: its icon tells them. Nowhere else", () => {
    const rests = () => {
      const client = new QueryClient();
      const Page = () => (useLocalAlerts(), null);
      renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
      return (client.getQueryCache().findAll({ queryKey: ["alerts", "local"] })[0]!.options as QueryObserverOptions).refetchIntervalInBackground;
    };
    expect(rests()).toBe(false);
    const does = () => {};
    vi.stubGlobal("window", { stormcentralDesktop: { platform: "win32", setTrayStatus: does, showWindow: does, getSettings: does, setSettings: does } });
    expect(rests()).toBe(true);
  });

  it("is the place's warnings, sooner after a failure, and at once when the page is looked at again or the connection is back", async () => {
    vi.stubGlobal("window", {});
    environmentManager.setIsServer(() => false);
    vi.useFakeTimers({ now: NOW });
    Object.assign(useAppStore.getInitialState(), { hydrated: true, location: { ...EDGE, name: "Here", source: "gps" } });
    let up = false;
    vi.mocked(getJson).mockClear().mockImplementation(async () => {
      if (!up) throw new HttpError("no", 403, "/api/alerts");
      return answer() as never;
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Page = () => {
      useLocalAlerts();
      return null;
    };
    renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
    client.mount();
    const stop = new QueryObserver(client, client.getQueryCache().getAll()[0]!.options as QueryObserverOptions).subscribe(() => {});
    const after = async (seconds: number) => {
      const before = vi.mocked(getJson).mock.calls.length;
      await vi.advanceTimersByTimeAsync(seconds * 1000);
      return vi.mocked(getJson).mock.calls.length - before;
    };
    expect([vi.mocked(getJson).mock.calls.length, await after(1)]).toEqual([1, 0]);
    // Each device has its own time between 22 and 38 seconds.
    expect(await after(22 - 1)).toBe(0);
    expect(await after(38 - 22)).toBe(1);
    const back = async (turn: (on: boolean) => void) => {
      const before = vi.mocked(getJson).mock.calls.length;
      turn(false);
      turn(true);
      await after(0);
      return vi.mocked(getJson).mock.calls.length - before;
    };
    const look = (on: boolean) => focusManager.setFocused(on);
    const connect = (on: boolean) => onlineManager.setOnline(on);
    expect([await back(look), await back(connect)]).toEqual([1, 1]);
    // Answered: back to once a minute, and a look back asks nothing.
    up = true;
    expect([await back(look), await back(look), await back(connect), await after(59), await after(2)]).toEqual([1, 0, 0, 0, 1]);
    stop();
    client.unmount();
    client.clear();
    focusManager.setFocused(undefined);
  });

  it("is a spot's own answer, at once when another was asked for since", async () => {
    const there = { ...destination(EDGE, 200, 0.145), name: "There", source: "gps" as const };
    vi.stubGlobal("window", {});
    environmentManager.setIsServer(() => false);
    vi.useFakeTimers({ now: NOW });
    const client = new QueryClient();
    const Page = () => {
      useLocalAlerts();
      return null;
    };
    const visit = async (location: typeof there) => {
      Object.assign(useAppStore.getInitialState(), { hydrated: true, location });
      renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
      const query = client.getQueryCache().find({ queryKey: qk.localAlerts(location) })!;
      vi.mocked(getJson).mockClear();
      const stop = new QueryObserver(client, query.options as QueryObserverOptions).subscribe(() => {});
      await vi.advanceTimersByTimeAsync(5_000);
      stop();
      return vi.mocked(getJson).mock.calls.length;
    };
    const home = { ...EDGE, name: "Here", source: "gps" as const };
    expect(await visit(home)).toBe(1);
    // The same answer is good for a minute.
    expect(await visit(home)).toBe(0);
    expect(await visit(there)).toBe(1);
    expect(await visit(home)).toBe(1);
    expect(await visit(home)).toBe(0);
    client.clear();
  });

  it("is the open warning's text, until the NWS has replaced it", async () => {
    const lean = alert({ id: "urn:oid:2.49.0.1.840.0.1.001.1", source: "nws", lean: true });
    expect(await asked(() => useAlertText(lean), { alert: lean, text: null, replaced: false }, 3)).toBe(4);
    expect(await asked(() => useAlertText(lean), { alert: lean, text: null, replaced: true }, 3)).toBe(1);
    const discussion = { ...lean, source: "spc" as const, url: "https://mesonet.agron.iastate.edu/api/1/nwstext/202612240040-KWNS-ACUS11-SWOMCD" };
    expect(await asked(() => useAlertText(discussion), { alert: null, text: "MD" }, 3)).toBe(1);
  });
});

describe("the hazard lists", () => {
  it("count as checked just now when the server says that nothing has changed", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      // The very same answer, as a browser gives it for a 304: the time in it is that of the last change.
      const same = { alerts: [], updated: new Date(NOW - 3_600_000).toISOString(), failed: [], made: { run: "a", n: 1 } };
      const client = new QueryClient();
      const load = () => client.fetchQuery({ queryKey: ["hazards", "eccc"], queryFn: async () => newestHazards(structuredClone(same), client.getQueryData(["hazards", "eccc"])), structuralSharing: sameHazards });
      await load();
      const first = client.getQueryData(["hazards", "eccc"]);
      vi.setSystemTime(NOW + 60_000);
      await load();
      expect(client.getQueryData(["hazards", "eccc"])).toBe(first);
      expect(client.getQueryState(["hazards", "eccc"])!.dataUpdatedAt).toBe(NOW + 60_000);
    } finally {
      vi.useRealTimers();
    }
  });
});
