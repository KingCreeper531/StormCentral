import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http-error";
import type { AlertsResponse } from "../api/types";
import { alertsFeed } from "./alerts";
import { loadNws, wwaSays } from "./hazards";
import { setUpstreamTransport } from "./upstream";

vi.mock("./hazards", () => ({ loadNws: vi.fn(async () => ({ alerts: [], missing: [] })), wwaSays: vi.fn(() => ({ made: 0, vtec: new Map() })) }));

const MIN = 60_000;
const feature = (id: string, event: string, at?: [lat: number, lon: number]) => ({
  properties: { id, event, sent: new Date().toISOString(), expires: new Date(Date.now() + 60 * MIN).toISOString(), parameters: {} },
  geometry: at ? { type: "Polygon", coordinates: [[[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [-0.2, -0.2]].map(([x, y]) => [at[1] + x!, at[0] + y!])] } : null,
});
/** What the weather service says of a place, and of everybody's list: its alerts, a status that isn't 200, or nothing at all. */
let place: () => object[] | number | "hangs";
let all: () => object[] | number;
/** Everything that is out, and the zones a place is in: not to be had, but for the tests about them. */
let everything: () => object[] | number = () => 503;
let zones: () => object | number | "hangs" = () => 503;
/** A place of its own for each test: the feed keeps answers. */
let lat = 30;
const load = (query = `lat=${lat}&lon=-97`) => alertsFeed.load(new URLSearchParams(query)) as Promise<AlertsResponse>;
const events = (r: AlertsResponse) => r.alerts.map((a) => a.event);

// The clock here runs faster than a file is read.
beforeAll(async () => void (await Promise.all([import("./everything"), import("./archive-list")])));
beforeEach(() => {
  lat += 1;
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24) + lat * 60 * MIN });
  setUpstreamTransport(async (url) => {
    if (url.includes("/points/")) {
      const properties = zones();
      if (properties === "hangs") return new Promise(() => {});
      if (typeof properties === "number") throw new HttpError("no", properties, url);
      return { properties };
    }
    const said = url.includes("point=") ? place() : url.includes("event=") ? all() : everything();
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
      const got = await after(5_000, load());
      expect(got).toMatchObject({ partial: true, alerts: [{ id: "in" }] });
    }
    // Kept for a short while only, so that the whole answer is seen soon.
    expect((alertsFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(new URLSearchParams("lat=1&lon=1"), { alerts: [], partial: true })).toBe(15);
  });

  it("gets one whose line it is exactly on, as the weather service counts it", async () => {
    // Its eastern edge; and 100 m past that.
    all = () => [feature("line", "Tornado Warning", [lat, -97.2])];
    place = () => 503;
    expect(await after(5_000, load())).toMatchObject({ partial: true, alerts: [{ id: "line" }] });
    expect((await after(5_000, load(`lat=${lat}&lon=-96.999`))).alerts).toEqual([]);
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
    const got = await after(5_000, load());
    expect(got.partial).toBe(true);
    expect(got).not.toHaveProperty("old");
    expect(events(got)).toEqual(["Flash Flood Warning", "Tornado Watch"]);
  });

  it("gets an error, as before, when there's no national list either, or it's outside the United States", async () => {
    place = () => 503;
    all = () => 503;
    vi.setSystemTime(Date.now() + 30 * MIN);
    await expect(after(6_000, load())).rejects.toMatchObject({ status: 503 });
    all = () => [];
    // Berlin, Toronto, Monterrey: the national list has none for them, and saying so would mean nothing.
    for (const at of ["lat=52.5&lon=13.4", "lat=43.7&lon=-79.4", "lat=25.7&lon=-100.3"]) await expect(after(6_000, load(at))).rejects.toMatchObject({ status: 503 });
    place = () => 400;
    await expect(after(6_000, load())).rejects.toMatchObject({ status: 400 });
  });

  describe("and the list of everything that is out", () => {
    const Z = "https://api.weather.gov/zones";
    const zoned = (id: string, event: string, ...affectedZones: string[]) => {
      const f = feature(id, event);
      return { ...f, properties: { ...f.properties, affectedZones } };
    };
    const miami = { type: "land", forecastZone: `${Z}/forecast/FLZ173`, county: `${Z}/county/FLC086`, fireWeatherZone: `${Z}/fire/FLZ174` };
    const list = () => [
      zoned("hurricane", "Hurricane Warning", `${Z}/forecast/FLZ172`, `${Z}/forecast/FLZ173`),
      zoned("next door", "Hurricane Warning", `${Z}/forecast/FLZ174`),
      zoned("watch", "Tornado Watch", `${Z}/county/FLC086`),
      zoned("fires next door", "Red Flag Warning", `${Z}/fire/FLZ173`),
      { ...feature("tornado", "Tornado Warning", [lat, -97]) },
      // Drawn, and not over the place, though in its county.
      { ...feature("elsewhere", "Flood Warning", [lat + 3, -97]), properties: { ...feature("elsewhere", "Flood Warning").properties, affectedZones: [`${Z}/county/FLC086`] } },
    ];
    const ids = (r: AlertsResponse) => r.alerts.map((a) => a.id).sort();
    beforeEach(() => {
      place = () => 503;
      all = () => [feature("tornado", "Tornado Warning", [lat, -97])];
      everything = list;
      // Past what the feed kept from the test before.
      vi.setSystemTime(Date.now() + 30 * MIN);
    });
    afterEach(() => {
      everything = zones = () => 503;
      vi.mocked(loadNws).mockResolvedValue({ alerts: [], missing: [] });
    });

    it("gets its whole own list by the zones it's in, somebody who just opens the page too, and none of a neighbor's", async () => {
      zones = () => miami;
      const start = Date.now();
      const got = await after(5_000, load());
      expect(ids(got)).toEqual(["hurricane", "tornado", "watch"]);
      expect(got).not.toHaveProperty("partial");
      // The zones are known from now on: for a day, and while the service doesn't answer or is slow, for a week.
      for (const [days, answer] of [[0.01, 503], [3, 503], [3.1, "hangs"], [8, 503]] as const) {
        zones = () => answer;
        vi.setSystemTime(start + days * 1440 * MIN);
        expect((await after(5_000, load())).partial, `${days} days`).toBe(days === 8 ? true : undefined);
      }
    });

    it("has a tornado warning that's newer than that list, and not one that's over since", async () => {
      zones = () => miami;
      const old = feature("over", "Tornado Warning", [lat, -97]);
      everything = () => [...list().slice(0, 4), old];
      all = () => [old];
      await after(5_000, load());
      lat += 0.1;
      vi.setSystemTime(Date.now() + 1.2 * MIN);
      all = () => [feature("new", "Tornado Warning", [lat, -97])];
      const got = await after(5_000, load());
      expect([ids(got), got.partial]).toEqual([["hurricane", "new", "watch"], undefined]);
    });

    it("never takes that list for whole when it's empty, or has one that doesn't say where it is", async () => {
      zones = () => miami;
      everything = () => [];
      let got = await after(5_000, load());
      expect([ids(got), got.partial]).toEqual([["tornado"], true]);
      vi.setSystemTime(Date.now() + 30 * MIN);
      everything = () => [...list(), feature("anywhere", "Blizzard Warning")];
      got = await after(5_000, load());
      expect(got.partial).toBe(true);
    });

    it("isn't asked for the zones of the same place more than once a minute while they can't be had", async () => {
      let asked = 0;
      zones = () => (asked++, { type: "land" });
      for (let i = 0; i < 3; i++) await after(5_000, load());
      expect(asked).toBe(1);
      vi.setSystemTime(Date.now() + 1.1 * MIN);
      await after(5_000, load());
      expect(asked).toBe(2);
    });

    it("isn't asked for zones again for a minute once such a question was refused", async () => {
      let asked = 0;
      zones = () => (asked++, 429);
      await after(5_000, load());
      const first = asked;
      expect(first).toBeGreaterThan(0);
      lat += 0.1;
      await after(5_000, load());
      expect(asked).toBe(first);
      vi.setSystemTime(Date.now() + 1.1 * MIN);
      lat += 0.1;
      await after(5_000, load());
      expect(asked).toBeGreaterThan(first);
    });

    it("isn't asked about each of a crowd while it only has errors, and then about one until it answers again", async () => {
      let asked = { zones: 0, list: 0 };
      zones = () => (asked.zones++, 503);
      everything = () => (asked.list++, 503);
      const spots = (n: number) => Promise.all(Array.from({ length: n }, () => ((lat += 0.01), load())));
      for (let i = 0; i < 4; i++) for (const r of await after(5_000, spots(5))) expect(ids(r)).toEqual(["tornado"]);
      // Five at once before the first error was here, each tried twice; then one spot of each five.
      expect(asked.zones).toBeLessThanOrEqual(16);
      expect(asked.list).toBeLessThanOrEqual(8);
      zones = () => miami;
      everything = list;
      asked = { zones: 0, list: 0 };
      vi.setSystemTime(Date.now() + 20_000);
      await after(5_000, spots(1));
      expect((await after(5_000, spots(3))).map((r) => r.partial)).toEqual([undefined, undefined, undefined]);
    });

    it("still gets its hurricane warning while nine questions in ten fail: others' errors don't keep its own from being asked", async () => {
      let n = 0;
      zones = () => (n++ % 10 === 9 ? miami : 503);
      // Everybody asks again every 30 seconds, a hundred places at a hundred different moments.
      const places = Array.from({ length: 100 }, (_, i) => ({ at: lat + i / 100, sees: false }));
      const query = (at: number) => `lat=${at}&lon=-97`;
      for (let round = 0; round < 30; round++)
        for (const p of places) {
          if (!p.sees) void load(query(p.at)).then((r) => (p.sees = ids(r).includes("hurricane")), () => {});
          await vi.advanceTimersByTimeAsync(300);
        }
      expect(places.filter((p) => p.sees).length).toBeGreaterThan(80);
    });

    it("is still asked for the others' zones after an error about one place: a hurricane warning there isn't missed", async () => {
      zones = () => 503;
      expect((await after(5_000, load())).partial).toBe(true);
      zones = () => miami;
      lat += 0.1;
      const got = await after(5_000, load());
      expect([ids(got).includes("hurricane"), got.partial]).toEqual([true, undefined]);
    });

    it("still hears that something may be missing while its zones aren't known, or not all of them", async () => {
      const got = await after(5_000, load());
      expect([ids(got), got.partial]).toEqual([["tornado"], true]);
      lat += 0.1;
      zones = () => ({ ...miami, fireWeatherZone: "" });
      expect((await after(5_000, load())).partial).toBe(true);
      // At sea there's only one.
      lat += 0.1;
      zones = () => ({ type: "marine", forecastZone: `${Z}/forecast/FLZ173` });
      expect(ids(await after(5_000, load()))).toContain("hurricane");
    });

    it("gets then what our map surely has over it: not near the edge, where the outline is too rough", async () => {
      const box = (west: number) => ({ type: "Polygon", coordinates: [[[west, lat - 1], [west + 2, lat - 1], [west + 2, lat + 1], [west, lat + 1], [west, lat - 1]]] });
      const drawn = [{ id: "hurricane", geometry: box(-98) }, { id: "watch", geometry: box(-97.005) }, { id: "next door", geometry: box(-96.9) }, { id: "over", geometry: box(-98) }];
      vi.mocked(loadNws).mockResolvedValue({ alerts: drawn, missing: [] } as never);
      const got = await after(5_000, load());
      expect([ids(got), got.partial]).toEqual([["hurricane", "tornado"], true]);
      expect(got.alerts.find((a) => a.id === "hurricane")!.event).toBe("Hurricane Warning");
    });
  });

  describe("and nobody any list, but its map still has them (Boston, December 28, 2026)", () => {
    const box = (west: number) => ({ type: "Polygon", coordinates: [[[west, lat - 1], [west + 2, lat - 1], [west + 2, lat + 1], [west, lat + 1], [west, lat - 1]]] });
    const drawn = (id: string, event: string, west: number, more = {}) => ({ id, event, geometry: box(west), rank: 10, expires: new Date(Date.now() + 60 * MIN).toISOString(), ends: null, ...more });
    let made = 0;
    beforeEach(() => {
      // Past what the feed kept from the test before, and not out of the United States.
      vi.setSystemTime(Date.now() + 30 * MIN);
      lat -= 0.9;
      made = Date.now() - 10 * MIN;
      place = () => 502;
      all = () => [feature("tornado", "Tornado Warning", [lat, -97])];
      vi.mocked(wwaSays).mockImplementation(() => ({ made, vtec: new Map([["wind", "/O.CON.KBOX.HW.W.0009.000000T0000Z-000000T0000Z/"]]) }));
    });
    afterEach(() => {
      vi.mocked(loadNws).mockResolvedValue({ alerts: [], missing: [] });
      vi.mocked(wwaSays).mockImplementation(() => ({ made: 0, vtec: new Map() }));
    });

    it("gets the warnings for its county from there, hears since when they're known, and that some may be missing", async () => {
      vi.mocked(loadNws).mockResolvedValue({
        alerts: [
          drawn("wind", "High Wind Warning", -98),
          drawn("flood", "Coastal Flood Warning", -98),
          drawn("beyond", "Blizzard Warning", -96.9),
          // Its storms' warnings are told by the list that's kept for those.
          drawn("old tornado", "Tornado Warning", -98),
          // Alaska's for the water: the message ran out hours ago, the gale goes on, and the weather service's list still had it.
          drawn("gale", "Gale Warning", -98, { sent: new Date(made - 900 * MIN).toISOString(), expires: new Date(made - 60 * MIN).toISOString(), ends: new Date(Date.now() + 300 * MIN).toISOString() }),
          drawn("later", "Winter Storm Watch", -98, { expires: "" }),
        ],
        missing: [],
      } as never);
      const got = await after(5_000, load());
      expect(got.partial).toBe(true);
      expect(got.othersUpdated).toBe(new Date(made).toISOString());
      expect(got.alerts.map((a) => a.id).sort()).toEqual(["flood", "gale", "later", "tornado", "wind"]);
      // By its number it's known as the one that was told before the weather service went quiet.
      expect(got.alerts.find((a) => a.id === "wind")).toMatchObject({ geometry: null, vtec: "/O.CON.KBOX.HW.W.0009.000000T0000Z-000000T0000Z/" });
    });

    it("counts in a place at a rough line, on either side of it, and none 2 km away, nor ashore what is for the water beside it", async () => {
      const km = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
      const at = (id: string, event: string, off: number) => drawn(id, event, -97 + off * km);
      vi.mocked(loadNws).mockResolvedValue({ alerts: [at("inside", "High Wind Warning", -0.3), at("outside", "Blizzard Warning", 0.8), at("off", "Flood Watch", 2), at("at sea", "Storm Warning", 0.3), at("on the water", "Gale Warning", -0.3)], missing: [] } as never);
      expect((await after(5_000, load())).alerts.map((a) => a.id).sort()).toEqual(["inside", "on the water", "outside", "tornado"]);
    });

    it("isn't told of one that was taken back, nor for ever of one without an end, on a map that stands still", async () => {
      const iso = (t: number) => new Date(t).toISOString();
      const [taken, later] = [{ sent: iso(made - 5 * MIN), expires: iso(made + 10 * MIN) }, iso(Date.now() + 25 * 60 * MIN)];
      const lean = { lean: true, source: "nws" };
      vi.mocked(loadNws).mockResolvedValue({
        alerts: [
          // Gloucester, December 27: a Coastal Flood Watch, taken back by a message that ran out after a quarter of an hour.
          drawn("taken back", "Coastal Flood Watch", -98, { ...taken, ends: later }),
          drawn("river, over", "Flood Warning", -98, { ...lean, ...taken }),
          drawn("goes on", "Winter Storm Watch", -98, { sent: iso(made - 5 * MIN), expires: iso(made + 300 * MIN), ends: later }),
          drawn("short", "Air Quality Alert", -98, { ...taken, expires: iso(made + 20 * MIN) }),
          drawn("river", "Flood Warning", -98, { ...lean, sent: iso(made - 700 * MIN), expires: iso(made + 5 * MIN) }),
        ],
        missing: [],
      } as never);
      const ids = async () => (await after(5_000, load())).alerts.map((a) => a.id).filter((id) => id !== "tornado").sort();
      expect(await ids()).toEqual(["goes on", "river", "short"]);
      vi.setSystemTime(Date.now() + 7 * 60 * MIN);
      expect(await ids()).toEqual(["goes on"]);
    });

    it("says nothing by a map without its list, and tells what there is while outlines are missing", async () => {
      const wind = drawn("wind", "High Wind Warning", -98);
      const told = async (missing: string[] | null, alerts: unknown[]) => {
        vi.setSystemTime(Date.now() + 10 * MIN);
        vi.mocked(loadNws).mockResolvedValue({ alerts, missing } as never);
        const got = await after(5_000, load());
        return [got.alerts.map((a) => a.id).includes("wind"), !!got.othersUpdated, got.partial];
      };
      expect(await told(null, [])).toEqual([false, false, true]);
      expect(await told(["flood"], [wind])).toEqual([true, true, true]);
      expect(await told([], [wind])).toEqual([true, true, true]);
    });

    it("says nothing of a map that never came", async () => {
      made = 0;
      vi.mocked(loadNws).mockResolvedValue({ alerts: [drawn("wind", "High Wind Warning", -98)], missing: [] } as never);
      const got = await after(5_000, load());
      expect([got.alerts.map((a) => a.id), got.partial, got.othersUpdated]).toEqual([["tornado"], true, undefined]);
    });
  });

  // Last: the weather service still owes the crowd its answers.
  it("gets them at once while questions are refused or stand in line, and its own list when that is here already", async () => {
    all = () => [];
    place = () => [];
    await load();
    const known = lat;
    place = () => 429;
    lat += 0.1;
    await after(5_000, load());
    place = () => "hangs";
    const crowd = Array.from({ length: 230 }, (_, i) => load(`lat=${lat}&lon=${-100 - i / 100}`));
    lat = known;
    expect(await load()).not.toHaveProperty("partial");
    for (const r of await after(450, Promise.all(crowd))) expect(r.partial).toBe(true);
  });
});
