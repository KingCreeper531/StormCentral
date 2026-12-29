import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reading } from "@/components/radar/radar-reading";
import { LATER } from "@/components/daily/doubt";
import { useDoubt, wary } from "@/components/daily/stage";
import type { Forecast } from "@/lib/api/open-meteo";
import { lookAtClock } from "@/lib/device-clock";
import { setClock, setSurelyPast, trueNow } from "@/lib/feeds/true-time";
import type { ReadingSaid, Weather } from "@/lib/radar/reading-words";
import { officialNow } from "@/lib/opening";
import { pageStorm } from "@/lib/radar/reading-storm";
import "@/lib/i18n/all";
import { useAppStore } from "@/store/app-store";
import { qk } from "./queries";
import { PageMode } from "./poll-as";
import { barePage } from "./test-page";
import { airportsNow } from "./use-airports-now";
import { useOpening, type OpeningModel } from "./use-opening";
import { lookAtStorms, setOverhead, useCame } from "./use-overhead";

const said = vi.hoisted(() => ({ now: null as ReadingSaid | null }));
vi.mock("./use-radar-reading", () => ({ useRadarReading: () => said.now }));
vi.mock("@/components/radar/loop-context", () => ({ useLoop: () => ({ loop: {} }) }));

const MIN = 60_000;
const THUNDER = "If you hear thunder, stay indoors.";
const NOW = Date.parse("2026-12-24T20:00:00Z");
const HERE = useAppStore.getState().location;
const AWAY = { ...HERE, lat: HERE.lat + 1 };
const NO_STORM = { place: HERE, say: { now: NOW }, tracks: [], unshown: [], opening: { warning: null, storm: null, alerts: [] } } as unknown as OpeningModel;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  setClock(0, true);
});
afterEach(() => {
  setClock(0, true);
  setSurelyPast(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const place of [HERE, AWAY]) {
    lookAtStorms(place, [], NOW, NOW);
    setOverhead(place, 0);
  }
});

/** Daily at these minutes after `NOW`, with the storms the tracking has then: until how many minutes after `NOW` nothing dry is said, or null. */
function daily() {
  const root = createRoot(barePage());
  let until: number | null = null;
  const Page = ({ m }: { m: OpeningModel }) => ((until = useDoubt(m)), null);
  const at = async (minutes: number, storms: { at: number; from?: string }[], place = HERE, trackStatus = "ready") => {
    const tracks = storms.map((s) => ({ from: "arriving", ...s, at: NOW + s.at * MIN }));
    const m = { place, trackStatus, tracksAsOf: trackStatus === "ready" ? NOW + minutes * MIN : 0, say: { now: NOW + minutes * MIN }, tracks, unshown: [], opening: { warning: null, storm: null, alerts: [] } } as unknown as OpeningModel;
    await act(async () => root.render(createElement(Page, { m })));
    return until === null ? null : (until - NOW) / MIN;
  };
  return { at, close: () => act(async () => root.unmount()) };
}

it("a storm that has arrived counts for an hour after it left the tracking", async () => {
  const { at, close } = daily();
  expect(await at(0, [{ at: 24 }])).toBe(84);
  expect(await at(23, [{ at: 24 }])).toBe(84);
  expect(await at(26, [])).toBe(84);
  expect(await at(30, [], AWAY)).toBeNull();
  expect(await at(83, [])).toBe(84);
  expect(await at(85, [])).toBeNull();
  await close();
});

it("promises nothing dry while an airport nearby reports thunder, whatever the forecast has", async () => {
  const m = { place: HERE, trackStatus: "ready", tracksAsOf: NOW, say: { now: NOW }, tracks: [], unshown: [], opening: { warning: null, storm: null, alerts: [] } } as unknown as OpeningModel;
  const root = createRoot(barePage());
  let said: number | null = null;
  const Page = ({ thunder }: { thunder?: object }) => ((said = useDoubt(m, { current: { thunder } } as unknown as Forecast)), null);
  await act(async () => root.render(createElement(Page, { thunder: { town: "Key West", km: 8, deg: 90 } })));
  expect(said).toBe(0);
  await act(async () => root.render(createElement(Page, {})));
  expect(said).toBeNull();
  await act(async () => root.unmount());
});

it("one that arrived while the phone was asleep counts too, but not for another place", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 16 }]);
  await at(13, [{ at: 16 }]);
  expect(await at(20, [], AWAY)).toBeNull();
  await close();
  const again = daily();
  await again.at(0, [{ at: 16 }]);
  await again.at(13, [{ at: 16 }]);
  expect(await again.at(20, [])).toBe(76);
  expect(await again.at(77, [])).toBeNull();
  await again.close();
});

it("one that arrived while somebody was on Radar counts too, unless Radar read that nothing falls", async () => {
  for (const [dry, until] of [[false, 76], [true, null]] as const) {
    const before = daily();
    await before.at(0, [{ at: 16 }]);
    await before.close();
    vi.setSystemTime(NOW + 18 * MIN);
    if (dry) setOverhead(HERE, 0);
    const after = daily();
    expect(await after.at(20, [])).toBe(until);
    await after.close();
    vi.setSystemTime(NOW);
    setOverhead(HERE, 0);
  }
});

it("a look without an answer doesn't say that the storm has turned away, nor does a dry reading before its time", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 40 }]);
  // Nobody has taken back what the page said of it.
  expect(await at(25, [], HERE, "failed")).toBe(100);
  await act(async () => setOverhead(HERE, 0));
  expect(await at(26, [], HERE, "loading")).toBe(100);
  expect(await at(41, [], HERE, "failed")).toBe(100);
  expect(await at(101, [], HERE, "failed")).toBeNull();
  await close();
  await act(async () => setOverhead(HERE, 0));
  const again = daily();
  await again.at(0, [{ at: 40 }]);
  await again.at(25, []);
  expect(await again.at(41, [], HERE, "failed")).toBeNull();
  await again.close();
});

let tone = "";
/** Daily with the storm tracking's own answers: until when nothing dry is said with this one, made then, or null. `wrong`: how many minutes the device's clock is fast, which nobody has said yet. */
function dailyAsked(wrong = 0) {
  vi.setSystemTime(NOW + wrong * MIN);
  // Not the test's own jump in time.
  lookAtClock();
  setClock(0, !wrong);
  const page = barePage();
  Object.assign(document, { visibilityState: "visible" });
  const client = new QueryClient();
  const root = createRoot(page);
  let seen: { m: OpeningModel; until: number | null } | undefined;
  const Page = ({ estimate }: { estimate: boolean }) => {
    const m = useOpening({ estimate });
    seen = { m, until: useDoubt(m) };
    return null;
  };
  const at = async (minutes: number, { storms, made, national, estimate = true }: { storms?: number[]; made?: number; national?: object[]; estimate?: boolean } = {}, place = useAppStore.getState().location) => {
    const { lat, lon } = place;
    await act(async () => void (await vi.advanceTimersByTimeAsync(NOW + (minutes + wrong) * MIN - Date.now())));
    await act(async () => {
      useAppStore.setState({ location: place });
      client.setQueryData(qk.localAlerts(place), { alerts: [], updated: "" });
      if (storms) client.setQueryData(["stormEta", Math.round(lat * 100) / 100, Math.round(lon * 100) / 100], { storms: storms.map((x) => ({ id: "a", arrivesAt: NOW + x * MIN, level: 2, lat, lon: lon - 0.3, headingDeg: 90, speedKt: 30, tvs: null })), updated: new Date(NOW + (made ?? minutes) * MIN).toISOString() });
      if (national) client.setQueryData(qk.nationalAlerts, { alerts: national, updated: new Date(NOW + minutes * MIN).toISOString() });
      root.render(createElement(QueryClientProvider, { client }, createElement(Page, { estimate })));
    });
    tone = seen!.m.tone;
    return [seen!.m.trackStatus, seen!.until && Math.floor((seen!.until - NOW) / MIN)];
  };
  return { at, close: () => act(async () => (root.unmount(), client.clear())) };
}

it("an old list without the storm, which the server gives out while its source fails, doesn't say that it has turned away; a new one does", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" } });
  const { at, close } = dailyAsked();
  expect(await at(13, { storms: [31], made: 13 })).toEqual(["ready", 91]);
  expect(await at(25, { storms: [], made: 14 })).toEqual(["ready", 91]);
  expect(await at(36, { storms: [], made: 14 })).toEqual(["ready", 91]);
  await close();
  const again = dailyAsked();
  expect(await again.at(50, { storms: [70] })).toEqual(["ready", 130]);
  expect(await again.at(52, { storms: [], made: 50 })).toEqual(["ready", 91]);
  expect(await again.at(92, { storms: [] })).toEqual(["ready", null]);
  await again.close();
  useAppStore.setState({ location: HERE });
});

it("an old list's storm counts where nobody had a newer one; where another tab had, one it no longer has stays gone", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" } });
  const { at, close } = dailyAsked();
  await at(0, { storms: [] });
  // From a server whose source fails.
  expect(await at(15, { storms: [30], made: 4 })).toEqual(["ready", 90]);
  expect(await at(32, { storms: [], made: 4 })).toEqual(["ready", 90]);
  await at(100, { storms: [114] });
  lookAtStorms(HERE, [], NOW + 103 * MIN, NOW + 103 * MIN);
  for (const minutes of [104, 113]) await at(minutes);
  expect(await at(116, { storms: [] })).toEqual(["ready", null]);
  await close();
  useAppStore.setState({ location: HERE });
});

it("a storm that isn't shown at the example's place is remembered there for its hour too", async () => {
  const { at, close } = dailyAsked();
  expect(await at(0, { storms: [16] })).toEqual(["ready", 76]);
  for (const minutes of [18, 75]) expect(await at(minutes, { storms: [] }), `minute ${minutes}`).toEqual(["ready", 76]);
  expect(await at(77, { storms: [] })).toEqual(["ready", null]);
  await close();
});

it("the storm of a neighbour's Tornado Warning that heads for the example's place counts there, also when the tracking doesn't have it", async () => {
  // The warned area ends 9 miles west of the place; the storm in it moves east at 40 knots.
  const ring = [[-97.9, 35.1], [-97.6, 35.1], [-97.6, 35.35], [-97.9, 35.35], [-97.9, 35.1]];
  const [sent, ends] = [-2, 40].map((minutes) => new Date(NOW + minutes * MIN).toISOString());
  const warning = { id: "n", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent, effective: sent, expires: ends, ends, areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, source: "nws", geometry: { type: "Polygon", coordinates: [ring] }, motion: { time: sent, headingDeg: 90, speedKt: 40, positions: [[-97.8, HERE.lat]] } };
  const { at, close } = dailyAsked();
  expect([await at(0, { storms: [], national: [warning] }), tone]).toEqual([["ready", 84], "frame"]);
  // It has arrived, and the warning was cancelled.
  expect(await at(26, { storms: [], national: [] })).toEqual(["ready", 84]);
  await close();
});

it("customizing the page, which leaves the tracking out, doesn't say that the storm has turned away", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" } });
  const { at, close } = dailyAsked();
  expect(await at(0, { storms: [16] })).toEqual(["ready", 76]);
  expect(await at(5, { estimate: false })).toEqual(["off", 76]);
  expect(await at(25, { estimate: false })).toEqual(["off", 76]);
  expect(await at(77, { estimate: false })).toEqual(["off", null]);
  await close();
  useAppStore.setState({ location: HERE });
});

it.each([30, 65])("on the road at %i mph the storm that arrives goes along, and where it was first seen keeps it too", async (mph) => {
  const on = (minutes: number) => ({ ...HERE, source: "gps" as const, lat: HERE.lat + (minutes * mph) / 60 / 69 });
  const { at, close } = dailyAsked();
  // Past 0.1 degree from where it began, before and after it arrived.
  for (let i = 0; i <= 26; i++) expect(await at(i, { storms: i <= 13 ? [13] : [] }, on(i)), `minute ${i}`).toEqual(["ready", 73]);
  expect(await at(27, { storms: [] }, { ...HERE, source: "search" })).toEqual(["ready", 73]);
  expect(await at(74, { storms: [] }, on(26))).toEqual(["ready", null]);
  expect(await at(75, { storms: [] }, on(0))).toEqual(["ready", null]);
  // One that turns away after a step is gone at once, also from where it was first seen.
  expect(await at(80, { storms: [120] }, on(200))).toEqual(["ready", 180]);
  expect(await at(81, { storms: [120] }, on(201))).toEqual(["ready", 180]);
  expect(await at(82, { storms: [] }, on(202))).toEqual(["ready", null]);
  await close();
  useAppStore.setState({ location: HERE });
});

it.each([90, 300])("a clock %i minutes slow that nobody has put right yet doesn't take a storm that has arrived for one that has turned away", async (slow) => {
  useAppStore.setState({ location: { ...HERE, source: "search" } });
  const { at, close } = dailyAsked(-slow);
  await at(0, { storms: [16, 50] });
  expect(await at(20, { storms: [] })).toEqual(["ready", 76]);
  setClock(slow * MIN, true);
  expect(await at(30, { storms: [] })).toEqual(["ready", 76]);
  expect(await at(77, { storms: [] })).toEqual(["ready", null]);
  await close();
  useAppStore.setState({ location: HERE });
});

it("a rain reading doesn't shorten the hour; one that nothing falls ends it", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 0 }]);
  await act(async () => setOverhead(HERE, NOW + 20 * MIN));
  expect(await at(5, [])).toBe(60);
  await act(async () => setOverhead(HERE, 0));
  expect(await at(6, [])).toBeNull();
  await close();
});

it("one that turned away or only passed by doesn't", async () => {
  const { at, close } = daily();
  expect(await at(0, [{ at: 24 }])).toBe(84);
  expect(await at(10, [])).toBeNull();
  expect(await at(20, [{ at: 21, from: "passing" }])).toBe(81);
  expect(await at(23, [])).toBeNull();
  await close();
});

it("goes by what Radar has just read over the place, until it reads that nothing falls or 15 minutes have gone", async () => {
  const read = async (weather: Weather) => {
    said.now = { text: weather, meaning: weather, weather };
    const root = createRoot(barePage());
    await act(async () => root.render(createElement(Reading, { archived: false, warned: false, model: NO_STORM })));
    await act(async () => root.unmount());
    const page = daily();
    const [soon, later] = [await page.at(1, []), await page.at(16, [])];
    await page.close();
    return [soon, later];
  };
  for (const weather of ["rain", "snow", "mix", "storm"] as const) expect(await read(weather), weather).toEqual([15, null]);
  for (const weather of ["dry", "soon", "ice", "unknown"] as const) {
    setOverhead(HERE, 0);
    expect(await read(weather), weather).toEqual([null, null]);
  }
  await read("rain");
  expect(await read("dry")).toEqual([null, null]);
});

it("a look or a reading at another place leaves what's known of this one alone", async () => {
  const { at, close } = daily();
  // On its way: a glance at the other place, and Radar reading that nothing falls there.
  expect(await at(0, [{ at: 16 }])).toBe(76);
  expect(await at(5, [], AWAY)).toBeNull();
  await act(async () => (vi.setSystemTime(NOW + 20 * MIN), setOverhead(AWAY, 0)));
  expect(await at(25, [])).toBe(76);
  // Arrived: the same, and a storm there has its own hour.
  expect(await at(30, [{ at: 31 }], AWAY)).toBe(91);
  expect(await at(35, [])).toBe(76);
  await act(async () => setOverhead(AWAY, 0));
  expect(await at(40, [])).toBe(76);
  await act(async () => setOverhead(HERE, 0));
  expect(await at(45, [])).toBeNull();
  await close();
});

it("a look at one neighbouring place after the other leaves the storm where it is, and one that turned away is gone from all of them", async () => {
  const [next, farther] = [0.08, 0.16].map((by) => ({ ...HERE, lat: HERE.lat + by }));
  const { at, close } = daily();
  await at(0, [{ at: 1 }, { at: 30 }]);
  await at(5, [], next);
  await at(6, [], farther);
  expect(await at(7, [])).toBe(61);
  await act(async () => (vi.setSystemTime(NOW + 8 * MIN), setOverhead(HERE, 0)));
  expect(await at(9, [])).toBeNull();
  expect(await at(10, [], next)).toBeNull();
  await close();
});

describe("on the device", () => {
  const kept = new Map<string, string>();
  let full = false;
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => (full ? (() => { throw new Error("full"); })() : void kept.set(k, v)), removeItem: (k: string) => void kept.delete(k) };
  const KEY = "stormcentral:overhead";
  beforeEach(() => {
    kept.clear();
    full = false;
  });
  type Page = typeof import("./use-overhead");
  /** The app as it starts, or another tab: its modules have nothing in them yet. */
  const start = async (): Promise<Page> => {
    vi.resetModules();
    vi.stubGlobal("localStorage", storage);
    return await import("./use-overhead");
  };
  const NO_LIST = -1;
  /** What is kept of storms and rain, apart from when a place's list was made. */
  const left = () => (JSON.parse(kept.get(KEY)!) as { until: number; times: number[] }[]).filter((s) => s.until || s.times.length);
  /** Daily's look with these storms, in a list made then, and until when nothing dry is said there after it. */
  const look = async (page: Page, minutes: number, storms: number[] = [], { place = HERE, made = minutes, from = "arriving", wrong = 0 } = {}) => {
    vi.setSystemTime(NOW + (minutes + wrong) * MIN);
    const now = trueNow();
    const root = createRoot(barePage());
    vi.stubGlobal("localStorage", storage);
    page.lookAtStorms(place, storms.map((at) => ({ at: NOW + at * MIN, from })), now, made === NO_LIST ? 0 : NOW + made * MIN);
    let until = 0;
    const Says = () => ((until = page.useOverhead(place, now)), null);
    await act(async () => root.render(createElement(Says)));
    await act(async () => root.unmount());
    return until ? (until - NOW) / MIN : null;
  };

  it("a page loaded anew remembers what was here, and what was on its way, for an hour", async () => {
    await look(await start(), 0, [16]);
    // Loaded anew after it arrived, and once more within the hour.
    expect(await look(await start(), 20)).toBe(76);
    expect(await look(await start(), 60)).toBe(76);
    // Then nothing is left of it on the device.
    expect(await look(await start(), 77)).toBeNull();
    expect(left()).toEqual([]);
    // A look at another place in between doesn't clear it, nor does the other place get it.
    await look(await start(), 79, [80]);
    expect(await look(await start(), 85, [], { place: AWAY })).toBeNull();
    expect(await look(await start(), 90)).toBe(140);
  });

  it("a page loaded anew knows of the one on its way before the tracking answers, until it says that it has turned away", async () => {
    await look(await start(), 0, [42]);
    const page = await start();
    expect(await look(page, 5, [], { made: NO_LIST })).toBe(102);
    expect(await look(page, 6)).toBeNull();
    expect(await look(await start(), 7, [], { made: NO_LIST })).toBeNull();
  });

  it("a clock that is fast forgets nothing until somebody has told the time, however often the page is loaded", async () => {
    await look(await start(), 0, [16]);
    const wrong = 90;
    setClock(0, false);
    for (const minutes of [20, 21]) {
      const page = await start();
      await look(page, minutes, [], { wrong });
      page.setOverhead(HERE, 0);
    }
    const page = await start();
    await look(page, 22, [], { wrong });
    setClock(-wrong * MIN, true);
    expect(await look(page, 23, [], { wrong })).toBe(76);
    expect(await look(page, 77, [], { wrong })).toBeNull();
    expect(left()).toEqual([]);
  });

  it("what was noted by a clock a day fast doesn't keep the page from saying dry", async () => {
    const page = await start();
    setClock(0, false);
    vi.setSystemTime(NOW + 1440 * MIN);
    page.setOverhead(HERE, trueNow() + 15 * MIN);
    expect(await look(page, 1440)).toBe(1455);
    setClock(-1440 * MIN, true);
    expect(await look(page, 1, [], { wrong: 1440 })).toBeNull();
    // Set right by hand, where only the weather service's list tells the time.
    setClock(0, false);
    setSurelyPast(-3 * MIN);
    expect(await look(page, 2)).toBeNull();
  });

  it("two tabs at two places don't take each other's storms away", async () => {
    const [norman, denver] = [await start(), await start()];
    await look(norman, 0, [16]);
    await look(denver, 1, [40], { place: AWAY });
    await look(norman, 2, [16]);
    // Both loaded anew after the storms arrived.
    expect(await look(await start(), 41)).toBe(76);
    expect(await look(await start(), 42, [], { place: AWAY })).toBe(100);
    // And what one tab saw at a place, the other knows there.
    expect(await look(norman, 43, [], { place: AWAY })).toBe(100);
  });

  it("a tab with an older list changes nothing where another went by a newer one, except for the storm of an official warning", async () => {
    const [older, newer] = [await start(), await start()];
    // One that the older list doesn't have yet.
    await look(older, 0);
    await look(newer, 3, [14]);
    expect(await look(older, 4, [], { made: 0 })).toBe(74);
    expect(await look(newer, 17)).toBe(74);
    expect(await look(await start(), 18)).toBe(74);
    // One that the newer list has taken back.
    await look(older, 100, [114]);
    expect(await look(newer, 103)).toBeNull();
    for (const minutes of [104, 113]) expect(await look(older, minutes, [114], { made: 100 }), `minute ${minutes}`).toBeNull();
    expect(await look(newer, 116)).toBeNull();
    expect(await look(older, 117, [118], { made: NO_LIST, from: "warning" })).toBe(178);
  });

  it("a list dated by a server's wrong clock doesn't keep later ones from counting", async () => {
    const page = await start();
    await look(page, 0, [], { made: 600 });
    expect(await look(page, 1, [14])).toBe(74);
    expect(await look(page, 2)).toBeNull();
  });

  it("a place without a storm is let go of before one with a storm, and soon", async () => {
    const page = await start();
    await look(page, 0, [16]);
    for (let i = 1; i < 8; i++) await look(page, i, [], { place: { ...HERE, lat: HERE.lat - i } });
    expect(JSON.parse(kept.get(KEY)!)).toHaveLength(5);
    expect(await look(page, 20)).toBe(76);
    await look(page, 41, [], { place: AWAY });
    expect(JSON.parse(kept.get(KEY)!)).toHaveLength(2);
  });

  it("keeps a few places at most, the last ones", async () => {
    const page = await start();
    for (let i = 0; i < 8; i++) await look(page, i, [50], { place: { ...HERE, lat: HERE.lat - i } });
    expect((JSON.parse(kept.get(KEY)!) as { place: { lat: number } }[]).map((s) => Math.round(HERE.lat - s.place.lat))).toEqual([7, 6, 5, 4, 3]);
  });

  it("drops what an earlier version kept, and what is broken", async () => {
    const at = NOW + 60 * MIN;
    const place = { lat: HERE.lat, lon: HERE.lon };
    for (const other of [{ at: place, until: at, due: { place, times: [at] } }, [{ place, until: at, asOf: at }], [{ until: at, times: [], asOf: at }], [null, 5, { place, until: "x", times: [at], asOf: at }], [{ place, until: 0, times: [null], asOf: at }], [{ place, until: at, times: [at] }], "x"]) {
      kept.set(KEY, JSON.stringify(other));
      expect(await look(await start(), 0), JSON.stringify(other)).toBeNull();
      expect(left()).toEqual([]);
    }
    kept.set(KEY, "{");
    expect(await look(await start(), 0)).toBeNull();
  });

  it("goes by what the page itself saw where nothing can be kept", async () => {
    const page = await start();
    await look(page, 0, [16]);
    full = true;
    await look(page, 1, [30]);
    expect(await look(page, 31)).toBe(90);
  });
});

it("says when a storm was due here, until it's dry again, and not of one that turned away or at another place", async () => {
  const root = createRoot(barePage());
  let came = 0;
  const Page = ({ place, now }: { place: typeof HERE; now: number }) => ((came = useCame(place, now)), null);
  const look = async (minutes: number, place = HERE) => {
    await act(async () => root.render(createElement(Page, { place, now: NOW + minutes * MIN })));
    return came && (came - NOW) / MIN;
  };
  const list = (minutes: number, ...times: number[]) => {
    vi.setSystemTime(NOW + minutes * MIN);
    lookAtStorms(HERE, times.map((m) => ({ at: NOW + m * MIN, from: "arriving" })), NOW + minutes * MIN, NOW + minutes * MIN);
  };
  list(0, 16);
  expect(await look(0)).toBe(0);
  list(20);
  expect(await look(20)).toBe(16);
  expect(await look(20, AWAY)).toBe(0);
  // Radar reads rain here: that says nothing else of when it came. Then it's dry.
  setOverhead(HERE, NOW + 90 * MIN);
  expect(await look(20)).toBe(16);
  setOverhead(HERE, 0);
  expect(await look(20)).toBe(0);
  // What was only rain or snow was no storm that was due.
  vi.setSystemTime(NOW + 20 * MIN);
  lookAtStorms(HERE, [{ at: NOW + 21 * MIN, from: "arriving", storm: { echo: true } }], NOW + 20 * MIN, NOW + 20 * MIN);
  expect(await look(22)).toBe(0);
  // Unless the same one was a storm by a later look.
  lookAtStorms(HERE, [{ at: NOW + 21 * MIN, from: "arriving", storm: {} }], NOW + 20 * MIN, NOW + 20 * MIN);
  expect(await look(23)).toBe(21);
  vi.setSystemTime(NOW + 23 * MIN);
  setOverhead(HERE, 0);
  // Gone from a fresh list long before its time: it turned away.
  list(21, 60);
  list(30);
  expect(await look(61)).toBe(0);
  await act(async () => root.unmount());
});

it("a strong storm overhead is never a calm day, and is said also while another is on its way", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  let doubt: number | null = null;
  const Page = () => ((m = useOpening()), (doubt = useDoubt(m)), null);
  const coming = { id: "TLX-B", etaMin: 25, arrivesAt: NOW + 25 * MIN, level: 2, distanceKm: 20, headingDeg: 90, speedKt: 26, maxHailIn: 1, maxDbz: 60, tvs: null, meso: null, radar: "TLX", stormId: "B", lat: HERE.lat, lon: HERE.lon - 0.2 };
  const look = async (o: object) => {
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated: new Date(NOW).toISOString() });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [], passing: [], turning: [], updated: new Date(NOW).toISOString(), ...o });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    return [m.tone, m.trackNote, m.tracks.length, doubt != null];
  };
  expect(await look({})).toEqual(["sky", null, 0, false]);
  expect(await look({ over: NOW - 4 * MIN })).toEqual(["frame", `A storm is over you or right beside you now. ${THUNDER}`, 0, true]);
  // No warning is out, and that stays true.
  expect(m.opening.noWarnings).not.toBeNull();
  expect(await look({ over: NOW - 12 * MIN })).toEqual(["frame", `A storm may be over you now. ${THUNDER}`, 0, true]);
  expect(await look({ over: NOW - 4 * MIN, storms: [coming] })).toEqual(["frame", `Another storm is over you now. ${THUNDER}`, 1, true]);
  // The one overhead is the one with an arrival: it leads, without a time and without a line of its own.
  expect(await look({ over: NOW - 4 * MIN, storms: [{ ...coming, over: NOW - 4 * MIN }] })).toEqual(["frame", null, 0, true]);
  expect(m.opening.storm).toMatchObject({ here: true, title: "Strong storm over you now" });
  // One that passes 5 miles off isn't overhead, and no calm sky either.
  expect(await look({ near: true })).toEqual(["frame", null, 0, true]);
  // The next scan doesn't have it: no calm sky at once, for it may be back with the one after.
  expect(await look({})).toEqual(["frame", null, 0, true]);
  // It has moved on: what falls behind it still counts for an hour.
  await act(async () => void (await vi.advanceTimersByTimeAsync(11 * MIN)));
  client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [], passing: [], turning: [], updated: new Date().toISOString() });
  expect(await look({})).toEqual(["sky", null, 0, true]);
  // Its radar has stopped sending: a new answer without it doesn't say that it's gone.
  expect(await look({ lost: { due: NOW + 25 * MIN } })).toEqual(["frame", expect.stringMatching(/^A storm was due here about .* Its radar has gone silent, so we can't see it now\. If you hear thunder/), 0, true]);
  // For one line: the time, and that nobody sees it.
  expect(m.trackNoteBrief).toMatch(/^A storm was due here about [^.]*\. We can't see it now\.$/);
  expect(await look({ lost: { over: NOW - 12 * MIN } })).toEqual(["frame", expect.stringMatching(/^A storm was over you at .* We can't see where it is now\./), 0, true]);
  expect(await look({ lost: {} })).toEqual(["frame", null, 0, true]);
  await act(async () => root.unmount());
  client.clear();
});

it("a strong echo that is no storm is told as rain or snow, without thunder, and isn't remembered as a storm", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  const Page = () => ((m = useOpening()), useDoubt(m), null);
  const key = ["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100];
  const look = async (min: number, o?: object, alerts: object[] = []) => {
    await act(async () => void (await vi.advanceTimersByTimeAsync(NOW + min * MIN - Date.now())));
    if (o) client.setQueryData(key, { storms: [], passing: [], turning: [], updated: new Date(NOW + min * MIN).toISOString(), ...o }, { updatedAt: NOW + min * MIN });
    client.setQueryData(qk.localAlerts(HERE), { alerts, updated: "" });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    return [m.tone, m.trackNote, m.trackNoteBrief];
  };
  const over = { over: NOW - 2 * MIN };
  const RAIN = "Rain or snow may be over you now, by the radar.";
  // The server doesn't say it: then it stays a storm.
  expect((await look(0, over))[1]).toBe(`A storm is over you or right beside you now. ${THUNDER}`);
  expect(await look(0, { ...over, overRain: true })).toEqual(["frame", RAIN, RAIN]);
  // An airport nearby reports thunder, or it is heard here: then it's a storm.
  const heard = (falls: string) => client.setQueryData(airportsNow(HERE).queryKey, { airports: [{ id: "KXXX", town: null, lat: HERE.lat, lon: HERE.lon, at: NOW - 5 * MIN, falls }] });
  heard("TSRA");
  expect((await look(0, { ...over, overRain: true }))[1]).toMatch(/^A storm is over you/);
  heard("-RA");
  expect((await look(0, { ...over, overRain: true }))[1]).toBe(RAIN);
  client.setQueryData(qk.forecast(useAppStore.getState().location), { current: { code: 95 } });
  expect((await look(0, { ...over, overRain: true }))[1]).toMatch(/^A storm is over you/);
  client.setQueryData(qk.forecast(useAppStore.getState().location), { current: { code: 61 } });
  // One with an arrival of its middle doesn't lead the page as a strong storm either.
  const slow = { id: "CCX-B", etaMin: 1, arrivesAt: NOW + MIN, level: 0, distanceKm: 1, headingDeg: 90, speedKt: 20, maxHailIn: 0, maxDbz: 52, tvs: null, meso: null, radar: "CCX", stormId: "B", lat: HERE.lat, lon: HERE.lon - 0.01, over: NOW - 2 * MIN };
  expect((await look(0, { ...over, overRain: true, storms: [slow] }))[1]).toBe(RAIN);
  expect(m.opening.storm).toBeNull();
  // Without a new answer nobody says that a storm was here.
  expect((await look(4))[1]).toBeNull();
  expect((await look(30))[1]).toBeNull();
  await act(async () => root.unmount());
  client.clear();
});

it("a storm overhead doesn't go away with the connection: only a new answer without it takes it away", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  const Page = () => ((m = useOpening()), useDoubt(m), null);
  const key = ["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100];
  const answer = (min: number, o: object) => client.setQueryData(key, { storms: [], passing: [], turning: [], updated: new Date(NOW + min * MIN).toISOString(), ...o }, { updatedAt: NOW + min * MIN });
  const at = async (min: number) => {
    await act(async () => void (await vi.advanceTimersByTimeAsync(NOW + min * MIN - Date.now())));
    // The warnings go on being answered: "no warnings" alone mustn't bring the calm sky back.
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated: "" });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    return [m.tone, m.trackNote?.replace(/[\u202f\u00a0]/g, " ").replace(/ [AP]M( \w+)?/, "").replace(/at \d+:/, "at H:")];
  };
  answer(0, { over: NOW - 2 * MIN });
  expect(await at(0)).toEqual(["frame", `A storm is over you or right beside you now. ${THUNDER}`]);
  for (const min of [4, 10, 25, 50]) expect(await at(min), `${min}`).toEqual(["frame", `A storm was over you at H:00. We can't see where it is now. ${THUNDER}`]);
  answer(51, {});
  expect(await at(51)).toEqual(["sky", undefined]);
  await act(async () => root.unmount());
  client.clear();
});

it("winter rain on its way gives way to an airport's rain also with such rain over the place, but not for minutes after a storm was there", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  // As on the page, which remembers what it saw.
  const Page = () => ((m = useOpening()), useDoubt(m), null);
  const echo = { id: "TLX-B", stormId: "B", radar: "TLX", etaMin: 32, arrivesAt: NOW + 32 * MIN, level: 0, distanceKm: 30, headingDeg: 90, speedKt: 30, maxHailIn: null, maxDbz: 52, tvs: null, meso: null, lat: HERE.lat, lon: HERE.lon - 0.33, onlyRain: true, echo: true };
  const look = async (min: number, o: object) => {
    await act(async () => void (await vi.advanceTimersByTimeAsync(NOW + min * MIN - Date.now())));
    const updated = new Date(NOW + min * MIN).toISOString();
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated });
    client.setQueryData(airportsNow(HERE).queryKey, { airports: [{ id: "KXXX", town: null, lat: HERE.lat, lon: HERE.lon, at: NOW, falls: "-RA" }] });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [echo], passing: [], turning: [], updated, ...o }, { updatedAt: NOW + min * MIN });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    return [m.opening.kind, m.opening.calm, m.tracks.map((l) => l.title).join()];
  };
  const over = { near: true, over: NOW - 2 * MIN };
  const gives = ["quiet", false, "Rain or snow"];
  const low = { ...over, nearRain: true };
  expect(await look(0, { near: true, nearRain: true })).toEqual(gives);
  expect(await look(1, { ...low, overRain: true })).toEqual(gives);
  expect(await look(2, { ...low, overRain: true })).toEqual(gives);
  expect(await look(3, {})).toEqual(gives);
  // A storm over the place: that one on its way leads, with all its words, and also for some minutes after it's gone.
  for (const [min, o] of [[4, { near: true, over: NOW + 3 * MIN }], [6, {}]] as const) {
    expect((await look(min, o))[0], String(min)).toBe("storm");
    expect(officialNow(m.opening, m.place, m.say)!.now).toMatch(/^An official warning can come any minute\./);
  }
  // Nor does an answer that calls what is there now mere rain take the minutes back.
  for (const [min, o] of [[7, { ...low, overRain: true }], [9, {}]] as const) expect((await look(min, o))[0], String(min)).toBe("storm");
  expect(await look(16, {})).toEqual(gives);
  // One with hail or rotation within 10 miles keeps the lead, also when it moves away; so does an answer that doesn't say.
  expect((await look(17, { near: true }))[0]).toBe("storm");
  expect(await look(18, { near: true, nearRain: true })).toEqual(gives);
  await act(async () => root.unmount());
  client.clear();
});

it("an ordinary storm keeps its time while the country's warnings aren't here, unless our server has asked them", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  const Page = () => ((m = useOpening()), null);
  const storm = { id: "TLX-B", etaMin: 32, arrivesAt: NOW + 32 * MIN, level: 0, distanceKm: 30, headingDeg: 90, speedKt: 30, maxHailIn: null, maxDbz: 57, tvs: null, meso: null, radar: "TLX", stormId: "B", lat: HERE.lat, lon: HERE.lon - 0.33 };
  const [w, e] = [storm.lon - 0.1, storm.lon + 0.1];
  const warning = { id: "w", event: "Severe Thunderstorm Warning", source: "nws", severity: "Severe", tags: [], sent: new Date(NOW).toISOString(), ends: null, expires: new Date(NOW + 40 * MIN).toISOString(), geometry: { type: "Polygon", coordinates: [[[w, HERE.lat - 0.1], [e, HERE.lat - 0.1], [e, HERE.lat + 0.1], [w, HERE.lat + 0.1], [w, HERE.lat - 0.1]]] } };
  const title = async (told: object, national?: object[]) => {
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated: new Date(NOW).toISOString() });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [{ ...storm, ...told }], passing: [], turning: [], updated: new Date(NOW).toISOString() });
    if (national) client.setQueryData(qk.nationalAlerts, { alerts: national, updated: new Date(NOW).toISOString() });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    return m.opening.storm!.title;
  };
  expect(await title({})).toMatch(/^Strong storm about \d/);
  expect(await title({ onlyRain: true })).toBe("Storm with rain near you within the hour");
  expect(await title({}, [])).toBe("Storm with rain near you within the hour");
  // No storm at all, by our server: rain or snow. Not where an airport nearby reports thunder.
  const echo = { onlyRain: true, quiet: true, echo: true };
  expect(await title(echo)).toBe("Rain or snow near you within the hour");
  expect(m.tracks.map((l) => [l.title, l.tag, l.plain.head])).toEqual([["Rain or snow", "Rain or snow", "Rain or snow"]]);
  expect(await title({ ...echo, arrivesAt: NOW + 10 * MIN })).toMatch(/^Rain or snow near you about \d/);
  // An airport within 10 miles, also beside rain: then it's never "only raining already".
  const report = (falls: string, min = 9, north = 0) => client.setQueryData(airportsNow(HERE).queryKey, { airports: [{ id: "KXXX", town: null, lat: HERE.lat + north / 111.2, lon: HERE.lon, at: NOW - min * MIN, falls }] });
  for (const falls of ["TS", "TSRA", "+TSSN", "TS -RA", "TSGS"]) {
    report(falls);
    expect(await title(echo), falls).toBe("Storm with rain near you within the hour");
    expect(officialNow(m.opening, m.place, m.say)!.now, falls).toMatch(/^An official warning can come any minute\./);
  }
  report("TS", 9, 17);
  expect(await title(echo)).toBe("Rain or snow near you within the hour");
  // Too far off to be heard here, but near enough to tell of rain: no storm gives way to it.
  report("TSRA", 9, 18);
  expect(await title(echo)).toBe("Rain or snow near you within the hour");
  // Hail there isn't "only raining" either.
  report("GS");
  expect(await title(echo)).toBe("Rain or snow near you within the hour");
  // Nor where the forecast has a thunderstorm in the hour it comes, or the one after.
  const hours = (at: number) => ({ current: { code: 61 }, hourly: { time: [0, 1, 2, 3, 4, 5].map((h) => (NOW + h * 60 * MIN) / 1000), code: [61, 61, 61, 61, 61, 61].map((c, i) => (i === at ? 95 : c)) } });
  for (const [at, says] of [[1, /^Storm/], [2, /^Storm/], [5, /^Rain or snow/]] as const) {
    client.setQueryData(qk.forecast(useAppStore.getState().location), hours(at));
    expect(await title(echo), String(at)).toMatch(says);
  }
  client.setQueryData(qk.forecast(useAppStore.getState().location), { current: { code: 71 } });
  // It doesn't lead where an airport nearby reports rain or snow already: it keeps its row, and the page isn't calm.
  report("");
  expect(await title(echo)).toMatch(/^Rain or snow/);
  report("-RA");
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  expect([m.opening.kind, m.opening.storm, m.opening.calm, m.tone, m.tracks.map((l) => l.title)]).toEqual(["quiet", null, false, "frame", ["Rain or snow"]]);
  // Whatever the airport says, one that is more a minute later leads at once: with lightning, hail, rotation or a warning.
  const quietly = async () => {
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [{ ...storm, ...echo }], passing: [], turning: [], updated: new Date(NOW).toISOString() });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    return m.opening.kind;
  };
  for (const [more, says] of [[{ onlyRain: true }, /^Storm with rain/], [{ ...echo, maxHailIn: 1.5 }, /^Rain and hail/], [{ ...echo, tvs: "TVS", level: 3 }, /^Rotating storm/]] as const) {
    expect(await quietly()).toBe("quiet");
    expect(await title(more), String(says)).toMatch(says);
  }
  expect(await quietly()).toBe("quiet");
  expect(await title(echo, [warning])).toMatch(/^Strong storm/);
  await title({ onlyRain: true }, []);
  // A report that is too old (over 75 minutes), or none, changes nothing.
  expect(await quietly()).toBe("quiet");
  report("-RA", 76);
  expect(await title(echo)).toMatch(/^Rain or snow/);
  report("-RA");
  expect(await quietly()).toBe("quiet");
  client.removeQueries({ queryKey: airportsNow(HERE).queryKey });
  await act(async () => root.render(null));
  expect(await title(echo)).toMatch(/^Rain or snow/);
  // Behind it a storm comes: that one leads, and what is only rain or snow stands in the list.
  const both = async (o: object) => {
    const key = ["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100];
    client.setQueryData(key, { storms: [{ ...storm, ...echo, arrivesAt: NOW + 8 * MIN }, { ...storm, id: "TLX-C", stormId: "C", arrivesAt: NOW + 14 * MIN, ...o }], passing: [], turning: [], updated: new Date(NOW).toISOString() });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    // What is read out is about the same storm.
    expect(pageStorm(m)!.title).toBe(m.opening.storm!.title);
    expect(pageStorm({ ...m, opening: { ...m.opening, storm: null } })!.title).toBe(m.opening.storm!.title);
    return [m.opening.storm!.title, ...m.tracks.map((l) => l.title)];
  };
  expect(await both({ level: 2, maxHailIn: 1.5, maxDbz: 64 })).toEqual([expect.stringMatching(/^Rain and hail about \d/), "Rain or snow", "Heaviest rain and hail"]);
  expect((await both({ onlyRain: true }))[0]).toMatch(/^Storm with rain near you about \d/);
  // Nor before a rotating one that only goes by.
  const by = { ...storm, id: "TLX-P", stormId: "P", level: 3, meso: 8, passesInMin: 20, passesAt: NOW + 20 * MIN, closestKm: 13, sideDeg: 180 };
  for (const [first, says] of [[echo, /^Rotating storm passes/], [{ onlyRain: true }, /^Storm with rain/]] as const) {
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [{ ...storm, ...first }], passing: [by], turning: [], updated: new Date(NOW).toISOString() });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(m.opening.storm!.title).toMatch(says);
  }
  await act(async () => useAppStore.setState({ language: "es" }));
  expect((await both({ level: 2, maxHailIn: 1.5, maxDbz: 64 }))[0]).toMatch(/^Lluvia y granizo/);
  expect((await both({ echo: true, onlyRain: true }))[0]).toMatch(/^Lluvia o nieve cerca de ti/);
  await act(async () => useAppStore.setState({ language: "en" }));
  // The page's own warnings know better than an answer from before.
  expect(await title(echo, [warning])).toMatch(/^Strong storm about \d/);
  await act(async () => root.unmount());
  client.clear();
});

describe("under a tornado warning a storm seen earlier never takes \"any minute\" away", () => {
  const ANY = "It can be here any minute.";
  const WAS = /A storm was over you at .* We can't see where it is now\.$/;
  /** The page with a warning over the place, minutes after `NOW`; `motion`: how the warned storm moves, by the warning. */
  async function film(motion: object | null) {
    useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let root = createRoot(barePage());
    let m!: OpeningModel;
    const Page = () => ((m = useOpening()), useDoubt(m), null);
    const key = ["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100];
    const ring = [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4], [-0.4, -0.4]].map(([x, y]) => [HERE.lon + x!, HERE.lat + y!]);
    const warning = { id: "w", event: "Tornado Warning", source: "nws", severity: "Extreme", urgency: "Immediate", certainty: "Observed", headline: null, description: "", instruction: null, areaDesc: "", sender: "NWS", hazards: {}, tags: [], color: "#f00", rank: 120, sent: new Date(NOW).toISOString(), effective: new Date(NOW).toISOString(), expires: new Date(NOW + 90 * MIN).toISOString(), ends: new Date(NOW + 90 * MIN).toISOString(), motion, geometry: { type: "Polygon", coordinates: [ring] } };
    const at = async (min: number) => {
      await act(async () => void (await vi.advanceTimersByTimeAsync(NOW + min * MIN - Date.now())));
      client.setQueryData(qk.localAlerts(HERE), { alerts: [warning], updated: new Date(NOW + min * MIN).toISOString() });
      await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
      return { soon: m.soon, note: m.trackNote, brief: m.trackNoteBrief, minutes: m.tracks.map((l) => l.minutes), status: m.trackStatus };
    };
    const answer = (o: object) => client.setQueryData(key, { storms: [], passing: [], turning: [], updated: new Date(NOW).toISOString(), ...o }, { updatedAt: NOW });
    const again = async () => {
      await act(async () => root.unmount());
      client.removeQueries({ queryKey: key });
      root = createRoot(barePage());
    };
    return { at, answer, again, close: () => act(async () => (root.unmount(), client.clear())) };
  }

  it("beside the time of another one on its way", async () => {
    const { at, answer, close } = await film(null);
    answer({ over: NOW - MIN, near: true, storms: [{ id: "TLX-B", etaMin: 25, arrivesAt: NOW + 25 * MIN, level: 2, distanceKm: 20, headingDeg: 90, speedKt: 26, maxHailIn: 1, maxDbz: 60, tvs: null, meso: null, radar: "TLX", stormId: "B", lat: HERE.lat, lon: HERE.lon - 0.2 }] });
    // Surely overhead: that says more.
    expect(await at(0)).toMatchObject({ note: expect.stringContaining("storm is over you") });
    const later = await at(18);
    expect(later).toMatchObject({ soon: ANY, note: expect.stringMatching(WAS) });
    expect(later.minutes).toEqual([7]);
    await close();
  });

  it("with the warned storm minutes away", async () => {
    // Due at minute 48, at 30 knots from the west.
    const km = (48 * 30 * 1.852) / 60;
    const { at, answer, close } = await film({ time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 30, positions: [[HERE.lon - km / (111.2 * Math.cos((HERE.lat * Math.PI) / 180)), HERE.lat]] });
    answer({ over: NOW - MIN, overAt: [HERE], near: true });
    await at(0);
    for (const min of [30, 41, 47]) {
      const { note, brief } = await at(min);
      expect(note, `${min}`).toMatch(/^(It can be here any minute\.|The storm is arriving now)/);
      expect(note, `${min}`).toMatch(WAS);
      expect(brief, `${min}`).toMatch(/^(It can be here any minute\.|The storm is arriving now)/);
    }
    await close();
  });

  it("while the tracking is still on its way after the page was loaded again", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const { at, answer, again, close } = await film(null);
    answer({ over: NOW - MIN, near: true });
    await at(0);
    await again();
    expect(await at(12)).toMatchObject({ status: "loading", soon: ANY });
    await close();
  });
});

it("says nothing dry on a page opened after a storm's radar went silent", async () => {
  useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
  for (const [lost, unsure] of [[undefined, false], [{ over: NOW - 22 * MIN }, true], [{ due: NOW + 8 * MIN }, true], [{}, true]] as const) {
    const client = new QueryClient();
    const root = createRoot(barePage());
    let seen: [doubt: boolean, wary: boolean] | undefined;
    const Page = () => {
      const m = useOpening();
      seen = [useDoubt(m) != null, wary(m)];
      return null;
    };
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated: new Date(NOW).toISOString() });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [], passing: [], turning: [], updated: new Date(NOW).toISOString(), lost });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    expect(seen, JSON.stringify(lost)).toEqual([unsure, unsure]);
    await act(async () => (root.unmount(), client.clear()));
  }
});

it("a report of rain that the forecast doesn't have counts also under a warning for a later day", async () => {
  const until = NOW + 40 * MIN;
  const rain = { current: { reported: { until } }, utcOffsetSeconds: -18_000 } as unknown as Forecast;
  const later = { ...NO_STORM, opening: { ...NO_STORM.opening, alerts: [{ event: "Winter Storm Warning", severity: "Severe", expires: new Date(NOW + 60 * 3_600_000).toISOString(), onset: new Date(NOW + 48 * 3_600_000).toISOString() }] } } as unknown as OpeningModel;
  const root = createRoot(barePage());
  let said: number | null = null;
  const Page = ({ m, f }: { m: OpeningModel; f?: Forecast }) => ((said = useDoubt(m, f)), null);
  const doubt = async (m: OpeningModel, f?: Forecast) => (await act(async () => root.render(createElement(Page, { m, f }))), said);
  expect([await doubt(later), await doubt(later, rain), await doubt(NO_STORM, rain), await doubt(NO_STORM)]).toEqual([LATER, until, until, null]);
  await act(async () => root.unmount());
});

describe("a storm that was lost with its radar", () => {
  const ring = [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4], [-0.4, -0.4]].map(([x, y]) => [HERE.lon + x!, HERE.lat + y!]);
  const warning = (event: string, description = "") => ({ id: event, event, source: "nws", severity: "Severe", urgency: "Immediate", certainty: "Likely", headline: null, description, instruction: null, areaDesc: "", sender: "NWS", hazards: {}, tags: [], color: "#f00", rank: 100, sent: new Date(NOW).toISOString(), effective: new Date(NOW).toISOString(), expires: new Date(NOW + 90 * MIN).toISOString(), ends: new Date(NOW + 90 * MIN).toISOString(), motion: null, geometry: { type: "Polygon", coordinates: [ring] } });
  const coming = (min: number) => ({ id: "TLX-B", etaMin: min, arrivesAt: NOW + min * MIN, level: 2, distanceKm: 20, headingDeg: 90, speedKt: 26, maxHailIn: 1, maxDbz: 60, tvs: null, meso: null, radar: "TLX", stormId: "B", lat: HERE.lat, lon: HERE.lon - 0.2 });
  async function look(alerts: object[], o: object): Promise<OpeningModel> {
    useAppStore.setState({ location: { ...HERE, source: "search" }, hydrated: false });
    const client = new QueryClient();
    const root = createRoot(barePage());
    let m!: OpeningModel;
    const Page = () => ((m = useOpening()), null);
    client.setQueryData(qk.localAlerts(HERE), { alerts, updated: new Date(NOW).toISOString() });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [], passing: [], turning: [], updated: new Date(NOW).toISOString(), ...o });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "daily" }, createElement(Page)))));
    await act(async () => (root.unmount(), client.clear()));
    return m;
  }
  const lost = { due: NOW + 8 * MIN };

  it.each([
    ["Flash Flood Warning", ""],
    ["Storm Surge Warning", ""],
    ["Evacuation Immediate", ""],
    ["Fire Warning", "Residents of Oak Creek must evacuate now."],
    ["Flood Warning", "The levee on the Black River has failed."],
    ["Flood Warning", "Water is rising after the failure of\nMiller Dam."],
    ["Dam Break Emergency", ""],
  ])("doesn't say to stay indoors under a %s, which tells people to move", async (event, text) => {
    for (const o of [{ lost }, { lost: { over: NOW - 12 * MIN } }, { over: NOW - 4 * MIN }]) {
      const { trackNote } = await look([warning(event, text)], o);
      expect(trackNote).toMatch(/^A storm /);
      expect(trackNote).not.toContain(THUNDER);
    }
  });
  it("still says it where nothing tells people to move", async () => {
    expect((await look([], { lost })).trackNote).toContain(THUNDER);
    expect((await look([warning("Flood Warning", "* WHERE...Black River below Miller Dam.")], { lost })).trackNote).toContain(THUNDER);
    expect((await look([warning("Shelter In Place Warning", "Do not evacuate.")], { lost })).trackNote).toContain(THUNDER);
  });
  it("comes before one that is farther away, also where there's room for one line only, and not before a nearer one", async () => {
    const SHORT = /^A storm was due here about [^.]*\. We can't see it now\.$/;
    const far = await look([warning("Flash Flood Warning")], { lost, storms: [coming(40)] });
    expect(far.tracks.map((l) => l.minutes)).toEqual([40]);
    expect(far.trackNoteBrief).toMatch(SHORT);
    expect((await look([warning("Flash Flood Warning")], { lost, storms: [coming(4)] })).trackNoteBrief).toBeNull();
    // Under a storm warning "any minute" stays the first thing.
    const under = await look([warning("Tornado Warning")], { lost, storms: [coming(40)] });
    expect([under.trackNoteBrief, under.soon]).toEqual([null, "It can be here any minute."]);
  });
});
