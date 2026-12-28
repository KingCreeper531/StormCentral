import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { earlyWarnings, keptEarly } from "./early-warnings";
import { qk } from "./queries";

const PLACE = { lat: 35.2, lon: -97.4 };
const at = (sec: number) => new Date(Date.UTC(2026, 4, 1, 22, 0, sec)).toISOString();
const box = (east: number) => ({ type: "Polygon" as const, coordinates: [[[east - 1, 34.7], [east, 34.7], [east, 35.7], [east - 1, 35.7], [east - 1, 34.7]]] });
const warning = (more: object = {}) => ({ id: "w", event: "Tornado Warning", source: "nws", tags: [], references: [], description: "", headline: null, geometry: box(-97), ...more }) as unknown as WeatherAlert;
const list = (sec: number | null, alerts: WeatherAlert[], more: object = {}): AlertsResponse => ({ alerts, updated: at(sec ?? 0), ...(sec != null && { listChanged: at(sec) }), ...more });
const ids = (alerts: readonly WeatherAlert[] | null | undefined) => alerts?.map((a) => a.id);

describe("which early warnings are kept", () => {
  const kept = (a: AlertsResponse, own?: AlertsResponse) => ids(keptEarly(a, own, PLACE).alerts);
  it("before the place has its own list: those that hold it, marked as early", () => {
    const { alerts } = keptEarly(list(0, [warning(), warning({ id: "elsewhere", geometry: box(-99) })]), undefined, PLACE);
    expect(alerts).toMatchObject([{ id: "w", early: true }]);
  });
  it("the newer list decides", () => {
    expect(kept(list(20, [warning()]), list(10, []))).toEqual(["w"]);
    expect(kept(list(10, [warning()]), list(20, []))).toEqual([]);
    expect(kept(list(10, [warning()]), list(10, []))).toEqual([]);
  });
  it("exactly on its line it stays, on either side of the few metres", () => {
    for (const east of [-97.4, -97.39998, -97.40002]) expect(kept(list(10, [warning({ geometry: box(east) })]), list(20, []))).toEqual(["w"]);
    expect(kept(list(10, [warning({ geometry: box(-97.399) })]), list(20, []))).toEqual([]);
  });
  it("an answer that says nothing of when, as where the weather service doesn't cover, takes none away", () => {
    expect(kept(list(10, [warning()]), list(null, [], { covered: false }))).toEqual(["w"]);
  });
  it("not what the place's own list has too, or has a newer message of", () => {
    expect(kept(list(20, [warning()]), list(10, [warning()]))).toEqual([]);
    expect(kept(list(20, [warning()]), list(10, [warning({ id: "next", references: ["w"] })]))).toEqual([]);
  });
});

describe("the page's early warnings", () => {
  let client: QueryClient;
  let country: AlertsResponse;
  let own: AlertsResponse;
  let asked: string[];
  const shown = () => ids(client.getQueryData<WeatherAlert[]>(["early", PLACE.lat, PLACE.lon]));
  const start = async () => {
    new QueryObserver(client, { queryKey: ["early", PLACE.lat, PLACE.lon], queryFn: () => earlyWarnings(client, PLACE), staleTime: Infinity }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(50);
  };
  const answer = async (data: AlertsResponse, ms = 50) => {
    client.setQueryData(qk.localAlerts(PLACE), data);
    await vi.advanceTimersByTimeAsync(ms);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    client = new QueryClient();
    asked = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const national = url.includes("national");
      asked.push(national ? "country" : "place");
      return new Response(JSON.stringify(national ? country : own), { status: 200 });
    });
  });
  afterEach(() => {
    client.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("go when a newer answer for the place comes without them, and nothing more is asked", async () => {
    country = list(10, [warning()]);
    await start();
    expect(shown()).toEqual(["w"]);
    await answer(list(20, []), 60_000);
    expect(shown()).toEqual([]);
    expect(asked).toEqual(["country"]);
  });
  it("stay when the answer is from before them, and the place is asked again at once, and four times at most", async () => {
    country = list(20, [warning()]);
    own = list(10, []);
    await start();
    await answer(own);
    expect(shown()).toEqual(["w"]);
    expect(asked).toContain("place");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.filter((a) => a === "place")).toHaveLength(4);
    expect(shown()).toEqual(["w"]);
    await answer(list(30, [warning()]));
    expect(shown()).toEqual([]);
  });
  it("on the line, stay as long as the newest list of the country has them", async () => {
    country = list(10, [warning({ geometry: box(-97.4) })]);
    await start();
    await answer(list(20, []));
    expect(shown()).toEqual(["w"]);
    expect(asked).not.toContain("place");
    country = list(30, []);
    await answer(list(40, []));
    expect(shown()).toEqual([]);
  });
  it("follow the country's list while the place can't be asked", async () => {
    country = list(10, []);
    await start();
    country = list(20, [warning()]);
    await client.fetchQuery({ queryKey: qk.localAlerts(PLACE), queryFn: () => Promise.reject(new Error("no")), retry: false }).catch(() => {});
    await vi.advanceTimersByTimeAsync(50);
    expect(shown()).toEqual(["w"]);
  });
  it("aren't taken from an old list or the archive's", async () => {
    for (const more of [{ old: 200 }, { from: "iem" }]) {
      client.clear();
      country = list(10, [warning()], more);
      await start();
      expect(shown()).toEqual([]);
    }
  });
});
