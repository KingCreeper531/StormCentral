import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http-error";
import type { AlertsResponse } from "../api/types";
import { alertsFeed } from "./alerts";
import { setUpstreamTransport } from "./upstream";

const MIN = 60_000;
const feature = (id: string, event: string, at?: [lat: number, lon: number]) => ({
  properties: { id, event, sent: new Date().toISOString(), expires: new Date(Date.now() + 60 * MIN).toISOString(), parameters: {} },
  geometry: at ? { type: "Polygon", coordinates: [[[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [-0.2, -0.2]].map(([x, y]) => [at[1] + x!, at[0] + y!])] } : null,
});
/** What the weather service says of a place, and of everybody's list: its alerts, a status that isn't 200, or nothing at all. */
let place: () => object[] | number | "hangs";
let all: () => object[] | number;
/** A place of its own for each test: the feed keeps answers. */
let lat = 30;
const load = (query = `lat=${lat}&lon=-97`) => alertsFeed.load(new URLSearchParams(query)) as Promise<AlertsResponse>;
const events = (r: AlertsResponse) => r.alerts.map((a) => a.event);

beforeEach(() => {
  lat += 1;
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24) + lat * 60 * MIN });
  setUpstreamTransport(async (url) => {
    const said = url.includes("point=") ? place() : all();
    if (said === "hangs") return new Promise(() => {});
    if (typeof said === "number") throw new HttpError("no", said, url);
    return { features: said };
  });
});
afterEach(() => void vi.useRealTimers());
const after = async <T>(ms: number, p: Promise<T>) => (void p.catch(() => {}), await vi.advanceTimersByTimeAsync(ms), p);

describe("a place the weather service gives no answer for", () => {
  it("gets the national warnings that hold it, and hears that it's only those", async () => {
    all = () => [feature("in", "Tornado Warning", [lat, -97]), feature("out", "Tornado Warning", [lat + 3, -97])];
    for (const status of [403, 503]) {
      place = () => status;
      const got = await after(1_000, load());
      expect(got).toMatchObject({ partial: true, alerts: [{ id: "in" }] });
    }
    // Kept for a short while only, so that the whole answer is seen soon.
    expect((alertsFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(new URLSearchParams("lat=1&lon=1"), { alerts: [], partial: true })).toBe(15);
  });

  it("gets them at a border too when the outline of the US doesn't load", async () => {
    vi.doMock("../us-outline-exact", () => {
      throw new Error("Failed to load chunk");
    });
    vi.resetModules();
    try {
      const answer = async (url: string) => {
        if (url.includes("point=")) throw new HttpError("no", 503, url);
        return { features: [feature("detroit", "Tornado Warning", [42.332, -83.046]), feature("keywest", "Tornado Warning", [24.556, -81.78])] };
      };
      (await import("./upstream")).setUpstreamTransport(answer);
      const { alertsFeed: feed } = await import("./alerts");
      for (const [id, place] of [["detroit", "lat=42.332&lon=-83.046"], ["keywest", "lat=24.556&lon=-81.78"]] as const)
        expect(await after(2_500, feed.load(new URLSearchParams(place)) as Promise<AlertsResponse>)).toMatchObject({ partial: true, alerts: [{ id }] });
    } finally {
      vi.doUnmock("../us-outline-exact");
      vi.resetModules();
    }
  });

  it("gets them within seconds when it doesn't answer at all, and its own list as soon as there is one", async () => {
    all = () => [];
    place = () => "hangs";
    expect(await after(5_100, load())).toMatchObject({ partial: true, alerts: [] });
    lat += 0.3;
    place = () => [feature("w", "Tornado Watch")];
    const own = await load();
    expect(own).not.toHaveProperty("partial");
    expect(events(own)).toEqual(["Tornado Watch"]);
  });

  it("keeps the watches of its last list, and has the newer warnings, once that list is old", async () => {
    all = () => [];
    place = () => [feature("w", "Tornado Watch"), feature("over", "Tornado Warning", [lat, -97])];
    await load();
    place = () => 503;
    all = () => [feature("new", "Flash Flood Warning", [lat, -97])];
    vi.setSystemTime(Date.now() + 2.5 * MIN);
    const got = await after(1_000, load());
    expect(got.partial).toBe(true);
    expect(got).not.toHaveProperty("old");
    expect(events(got)).toEqual(["Flash Flood Warning", "Tornado Watch"]);
  });

  it("gets an error, as before, when there's no national list either, or it's outside the United States", async () => {
    place = () => 503;
    all = () => 503;
    vi.setSystemTime(Date.now() + 30 * MIN);
    await expect(after(3_000, load())).rejects.toMatchObject({ status: 503 });
    all = () => [];
    // Berlin, Toronto, Monterrey: the national list has none for them, and saying so would mean nothing.
    for (const at of ["lat=52.5&lon=13.4", "lat=43.7&lon=-79.4", "lat=25.7&lon=-100.3"]) await expect(after(3_000, load(at))).rejects.toMatchObject({ status: 503 });
    place = () => 400;
    await expect(after(3_000, load())).rejects.toMatchObject({ status: 400 });
  });

  // Last: the weather service still owes the crowd its answers.
  it("gets them at once while questions are refused or stand in line, and its own list when that is here already", async () => {
    all = () => [];
    place = () => [];
    await load();
    const known = lat;
    place = () => 429;
    lat += 0.1;
    await after(1_000, load());
    place = () => "hangs";
    const crowd = Array.from({ length: 230 }, (_, i) => load(`lat=${lat}&lon=${-100 - i / 100}`));
    lat = known;
    expect(await load()).not.toHaveProperty("partial");
    for (const r of await after(450, Promise.all(crowd))) expect(r.partial).toBe(true);
  });
});
