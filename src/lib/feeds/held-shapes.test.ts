import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { heldShapes, type ListedAlert } from "./held-shapes";

const NOW = Date.UTC(2026, 11, 22, 23);
const MIN = 60_000;

/** A stand-in for the two services: what's out can change, and each kind of request can fail or take its time. */
function services() {
  const s = {
    out: [] as ListedAlert[],
    storms: [] as WeatherAlert[],
    /** Alerts of the storm kinds that api.weather.gov has without a polygon. */
    plain: [] as string[],
    asked: [] as ("all" | string[])[],
    takesAll: 0,
    lists: 0,
    listFails: false,
    stormsFail: false,
    /** Ids the map service sends no shape for, or not all of it. */
    without: new Set<string>(),
    takes: { list: 0, storms: 0, shapes: 0 },
  };
  const after = async <T,>(ms: number, run: () => T) => {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    return run();
  };
  return Object.assign(s, {
    source: {
      list: () => (s.lists++, after(s.takes.list, () => (s.listFails ? fail() : [...s.out]))),
      storms: () => after(s.takes.storms, () => (s.stormsFail ? fail() : { alerts: [...s.storms], out: new Set([...s.storms.map((a) => a.id), ...s.plain]) })),
      shapes: (which: "all" | string[]) => {
        s.asked.push(which);
        return after(which === "all" ? s.takesAll : s.takes.shapes, () => s.out.filter((r) => which === "all" || which.includes(r.id)).flatMap((r) => (s.without.has(r.id) ? (r.zones > 1 ? [{ alert: shape(r), zones: r.zones - 1 }] : []) : [{ alert: shape(r), zones: r.zones }])));
      },
    },
  });
}
const fail = (): never => {
  throw new Error("busy");
};
const alert = (id: string, endsInMin = 600) => ({ id, rank: 1, ends: null, expires: new Date(NOW + endsInMin * MIN).toISOString() }) as unknown as WeatherAlert;
const row = (id: string, extra: Partial<ListedAlert> = {}): ListedAlert => ({ id, zones: 1, rank: 10, end: NOW + 600 * MIN, ...extra });
/** An alert as the map service sends it: it ends when its list says. */
const shape = (r: ListedAlert) => alert(r.id, (r.end - NOW) / MIN);
const ids = (r: { alerts: WeatherAlert[] }) => r.alerts.map((a) => a.id).sort();

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Loads, and says how long that took. */
async function timed(load: () => ReturnType<ReturnType<typeof heldShapes>>) {
  const t = Date.now();
  let took = -1;
  const p = load().then((r) => ((took = Date.now() - t), r));
  while (took < 0) await pass(100);
  return { ...(await p), took };
}

describe("heldShapes on the server", () => {
  it("has nothing new to say when the service only lists the same alerts in another order", async () => {
    const s = services();
    s.out = [row("a"), row("b"), row("c")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    const first = await load();
    s.out.reverse();
    await pass(MIN + 1_000);
    expect(s.lists).toBeGreaterThan(1);
    expect(await load()).toBe(first);
    s.out = [row("a"), row("b"), row("d")]; // as many, but others
    await pass(MIN + 1_000);
    expect(ids(await load())).toEqual(["a", "b", "d"]);
  });

  it("asks only for the shapes it doesn't hold, and drops alerts that left the list or ended", async () => {
    const s = services();
    s.out = [row("a"), row("b"), row("soon", { end: NOW + 5 * MIN })];
    const load = heldShapes(s.source, { ahead: true });
    expect(ids(await load())).toEqual(["a", "b", "soon"]);
    expect(s.asked.flat().sort()).toEqual(["a", "b", "soon"]);

    s.asked = [];
    s.out = [row("a"), row("c"), row("soon", { end: NOW + 5 * MIN })];
    await pass(MIN);
    const next = await load();
    expect(ids(next)).toEqual(["a", "c", "soon"]);
    expect(next.missing).toEqual([]);
    expect(s.asked).toEqual([["c"]]);

    await pass(5 * MIN);
    expect(ids(await load())).toEqual(["a", "c"]);
  });

  it("gives the very same answer while nothing changes", async () => {
    const s = services();
    s.out = [row("a")];
    s.storms = [alert("tor")];
    const load = heldShapes(s.source, { ahead: true });
    const first = await load();
    s.storms = [alert("tor")];
    await pass(3 * MIN);
    expect(s.lists).toBeGreaterThan(2);
    expect(await load()).toBe(first);
  });

  it("answers a cold start in 3 seconds with the storm-based polygons, and says what's missing", async () => {
    const s = services();
    s.storms = [alert("tor")];
    s.out = [row("tor"), row("wind"), row("snow")];
    s.takes = { list: 5_000, storms: 300, shapes: 4_000 };
    const load = heldShapes(s.source, { ahead: true });
    const first = await timed(load);
    expect(first.took).toBeLessThanOrEqual(3_100);
    expect(ids(first)).toEqual(["tor"]);
    expect(first.missing).toBeNull(); // not even known what else is out
    await pass(2_500);
    expect((await load()).missing).toEqual(["wind", "snow"]);
    await pass(4_000);
    const full = await load();
    expect(ids(full)).toEqual(["snow", "tor", "wind"]);
    expect(full.missing).toEqual([]);
    expect(s.asked.flat()).not.toContain("tor"); // its polygon came with the storms
  });

  it("asks for the most dangerous first, a few small requests at a time", async () => {
    const s = services();
    s.out = [...Array.from({ length: 200 }, (_, i) => row(`low${i}`)), row("big", { zones: 90 }), row("tornado", { rank: 90 })];
    s.takes.shapes = 1_000;
    const load = heldShapes(s.source, { ahead: true });
    void load();
    await pass(500);
    expect(s.asked).toHaveLength(4);
    expect(s.asked[0]![0]).toBe("tornado");
    expect(Math.max(...s.asked.map((b) => b.length))).toBeLessThanOrEqual(25);
    await pass(5_000);
    expect((await load()).missing).toEqual([]);
    expect(s.asked.flat()).toHaveLength(202);
  });

  it("shares one refresh between everyone who asks", async () => {
    const s = services();
    s.out = [row("a")];
    s.takes.list = 1_000;
    const load = heldShapes(s.source, { ahead: true });
    const both = Promise.all([load(), load()]);
    await pass(1_000);
    const [x, y] = await both;
    expect(x).toBe(y);
    expect(s.lists).toBe(1);
  });

  it("answers at once from its copy while it refreshes, and changes the map in one go", async () => {
    const s = services();
    s.out = [row("svr")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    // The severe thunderstorm warning becomes a tornado warning, whose shape takes a while.
    s.out = [row("tor")];
    s.takes = { list: 1_000, storms: 0, shapes: 5_000 };
    await pass(62_000);
    const during = await timed(load);
    expect(during.took).toBeLessThanOrEqual(100);
    expect(ids(during)).toEqual(["svr"]);
    expect(during.missing).toEqual([]);
    await pass(5_000);
    expect(ids(await load())).toEqual(["tor"]);
  });

  it("doesn't keep a cancelled warning up while another one's shape won't load, and says that one is missing", async () => {
    const s = services();
    s.out = [row("cancelled"), row("stays")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.out = [row("stays"), row("new")];
    s.takes.shapes = 30_000;
    await pass(MIN + 11_000);
    const r = await load();
    expect(ids(r)).toEqual(["stays"]);
    expect(r.missing).toEqual(["new"]);
  });

  it("keeps an alert missing until all of its zones are here, and asks again", async () => {
    const s = services();
    s.out = [row("a", { zones: 3 }), row("b")];
    s.without.add("a");
    const load = heldShapes(s.source, { ahead: true });
    const r = await load();
    expect(ids(r)).toEqual(["b"]);
    expect(r.missing).toEqual(["a"]);
    s.without.clear();
    await pass(10_000);
    expect(await load()).toMatchObject({ missing: [] });
  });

  it("stands in for a failing list for six minutes and says how old it is, then that it doesn't know what's out", async () => {
    const s = services();
    s.out = [row("a")];
    s.storms = [alert("tor")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.listFails = true;
    s.storms = [alert("tor2")];
    // One failed try is nothing unusual.
    await pass(2 * MIN);
    expect(await load()).not.toHaveProperty("asOf");
    await pass(3 * MIN);
    const r = await load();
    expect(ids(r)).toEqual(["a", "tor2"]);
    expect(r).toMatchObject({ missing: [], asOf: NOW });
    await pass(20_000);
    expect(await load()).toBe(r); // nothing new to send meanwhile
    await pass(70_000);
    const late = await load();
    expect(ids(late)).toEqual(["tor2"]);
    expect(late.missing).toBeNull();
    expect(late).not.toHaveProperty("asOf");
    s.listFails = false;
    await pass(MIN);
    expect(ids(await load())).toEqual(["a", "tor2"]);
  });

  it("takes a storm warning off as soon as api.weather.gov has dropped it, though the map service still lists it", async () => {
    const s = services();
    const issued = NOW - 20 * MIN;
    s.out = [row("svr", { issued }), row("special", { issued }), row("wind")];
    s.storms = [alert("svr")];
    s.plain = ["special"]; // out, but without a polygon there
    const load = heldShapes(s.source, { ahead: true });
    expect(ids(await load())).toEqual(["special", "svr", "wind"]);
    // It becomes a tornado warning. The map service also lists one that api.weather.gov doesn't have yet.
    s.storms = [alert("tor")];
    s.out = [...s.out, row("new", { issued: NOW - 2 * MIN })];
    await pass(MIN + 1_000);
    const r = await load();
    expect(ids(r)).toEqual(["new", "special", "tor", "wind"]);
    expect(r.missing).toEqual([]);

    // An answer with nothing at all isn't taken for the end of every storm.
    s.storms = [];
    s.plain = [];
    await pass(MIN);
    expect(ids(await load())).toEqual(["new", "special", "svr", "wind"]);
    // A restarted server doesn't ask for the shape of one that's over.
    s.storms = [alert("tor")];
    s.plain = ["special"];
    s.asked = [];
    expect(ids(await heldShapes(s.source, { ahead: true })())).toEqual(["new", "special", "tor", "wind"]);
    expect(s.asked.flat()).not.toContain("svr");
  });

  it("draws the storm-based ones from the map service when api.weather.gov fails", async () => {
    const s = services();
    s.storms = [alert("tor")];
    s.out = [row("tor"), row("wind")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.stormsFail = true;
    await pass(5 * MIN);
    expect(ids(await load())).toEqual(["tor", "wind"]);
    const cold = heldShapes(s.source, { ahead: true });
    expect(ids(await cold())).toEqual(["tor", "wind"]);
  });

  it("asks for the whole map in one go as well when nearly all of it is missing, and takes whichever is first", async () => {
    const s = services();
    s.out = Array.from({ length: 1000 }, (_, i) => row(`a${i}`, { rank: i === 700 ? 99 : 10 }));
    s.takes = { list: 1_000, storms: 0, shapes: 14_000 }; // a bad moment: even small requests take long
    s.takesAll = 20_000;
    const load = heldShapes(s.source, { ahead: true });
    void load();
    await pass(16_000);
    expect(s.asked[0]).toEqual("all");
    expect(s.asked[1]).toContain("a700");
    expect((await load()).alerts).toHaveLength(75); // three small ones so far, with the most dangerous
    await pass(6_000);
    expect((await load()).missing).toEqual([]);
    expect(s.asked.length).toBeLessThan(10); // the rest needn't be asked for anymore

    s.asked = [];
    s.out = [...s.out, row("new")];
    await pass(1.5 * MIN);
    expect(s.asked).toEqual([["new"]]);
  });

  it("doesn't pass off the copy of a server that was asleep as current", async () => {
    for (const listMs of [1_000, 8_000]) {
      vi.setSystemTime(NOW);
      const s = services();
      s.out = [row("old"), row("stays")];
      const load = heldShapes(s.source, { ahead: true });
      await load();
      s.out = [row("stays"), row("watch")];
      s.takes = { list: listMs, storms: 0, shapes: 1_000 };
      vi.setSystemTime(NOW + 5 * MIN); // no timer ran meanwhile
      const r = await timed(load);
      expect(r.took).toBeGreaterThanOrEqual(1_000);
      expect(r.took).toBeLessThanOrEqual(3_100);
      if (listMs === 1_000) {
        expect(ids(r)).toEqual(["stays", "watch"]);
        expect(r).not.toHaveProperty("asOf");
      } else {
        expect(r.asOf).toBe(NOW); // not known in time: it says from when this is
        await pass(9_000);
        expect(ids(await load())).toEqual(["stays", "watch"]);
      }
    }
  });

  it("stops asking for shapes when the service has nothing at all, and stops refreshing ten minutes after the last visitor", async () => {
    const s = services();
    s.out = Array.from({ length: 500 }, (_, i) => row(`x${i}`));
    for (const r of s.out) s.without.add(r.id);
    const load = heldShapes(s.source, { ahead: true });
    const r = await load();
    expect(r.missing).toHaveLength(500);
    expect(s.asked.length).toBeLessThan(10);
    s.without.clear();
    await pass(12 * MIN);
    const lists = s.lists;
    await pass(30 * MIN);
    expect(s.lists).toBe(lists);
    // The copy is too old to show: this visitor waits for the new list, but the shapes are still here.
    s.takes.list = 1_000;
    s.asked = [];
    const back = await timed(load);
    expect(back.missing).toEqual([]);
    expect(back.took).toBeGreaterThanOrEqual(1_000);
    expect(s.asked).toEqual([]);
  });
});

describe("an alert whose end changes while its id stays", () => {
  const END = NOW + 600 * MIN;
  const LATER = NOW + 900 * MIN;
  const endOf = (r: { alerts: WeatherAlert[] }, id: string) => Date.parse(r.alerts.find((a) => a.id === id)!.expires);

  it("is loaded anew, alone and once, and stays on the map meanwhile", async () => {
    const s = services();
    s.out = [row("a"), row("b")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.asked = [];
    s.out = [row("a", { end: LATER }), row("b")];
    s.takes.shapes = 5_000;
    await pass(MIN);
    const meanwhile = await load();
    expect(ids(meanwhile)).toEqual(["a", "b"]);
    expect(meanwhile.missing).toEqual([]);
    expect(endOf(meanwhile, "a")).toBe(END);
    await pass(6_000);
    expect(endOf(await load(), "a")).toBe(LATER);
    await pass(5 * MIN);
    expect(s.asked).toEqual([["a"]]);
  });

  it("doesn't keep a new warning waiting", async () => {
    const s = services();
    s.out = [row("a"), row("b")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.asked = [];
    s.out = [row("a", { end: LATER, rank: 99 }), row("b"), row("new")];
    s.takes.shapes = 4_000;
    await pass(MIN + 4_500);
    expect(s.asked).toEqual([["new"], ["a"]]);
    expect(ids(await load())).toEqual(["a", "b", "new"]);
  });

  it("stays as it is while it can't be had, and is asked for again", async () => {
    const s = services();
    s.out = [row("a")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.out = [row("a", { end: LATER })];
    s.without.add("a");
    await pass(MIN);
    expect(await load()).toMatchObject({ alerts: [{ id: "a" }], missing: [] });
    s.without.clear();
    await pass(MIN);
    expect(endOf(await load(), "a")).toBe(LATER);
  });

  it("isn't asked for every minute when the service's shape says another end than its list", async () => {
    const s = services();
    s.out = [row("a")];
    const load = heldShapes({ ...s.source, shapes: async (which) => (await s.source.shapes(which)).map((g) => ({ ...g, alert: alert(g.alert.id, 1) })) }, { ahead: true });
    await load();
    await pass(5 * MIN);
    expect(s.asked).toEqual([["a"]]);
  });

  it("has api.weather.gov's new end at once, without asking the map service", async () => {
    const s = services();
    s.out = [row("tor", { issued: NOW - MIN })];
    s.storms = [alert("tor")];
    const load = heldShapes(s.source, { ahead: true });
    await load();
    s.storms = [alert("tor", 900)];
    s.out = [row("tor", { issued: NOW - MIN, end: LATER })];
    await pass(MIN);
    expect(endOf(await load(), "tor")).toBe(LATER);
    expect(s.asked).toEqual([]);
  });

  it("is loaded anew when it's from before a restart, and the others aren't", async () => {
    const s = services();
    s.out = [row("a", { end: LATER }), row("b")];
    const load = heldShapes(s.source, { ahead: true });
    load.restore([alert("a"), alert("b")]);
    await load();
    await pass(1_000);
    expect(endOf(await load(), "a")).toBe(LATER);
    expect(s.asked).toEqual([["a"]]);
  });
});

describe("heldShapes on a phone or in a browser", () => {
  it("waits for the refresh, since the next answer is minutes away, and does nothing in between", async () => {
    const s = services();
    s.out = [row("a")];
    const load = heldShapes(s.source, { ahead: false });
    await load();
    await pass(5 * MIN);
    expect(s.lists).toBe(1);
    s.out = [row("b")];
    s.takes.list = 4_000;
    const r = await timed(load);
    expect(ids(r)).toEqual(["b"]);
    expect(r.took).toBeGreaterThanOrEqual(4_000);
  });

  it("says it doesn't know what's out when a refresh fails, instead of giving its last list for current", async () => {
    const s = services();
    s.out = [row("a")];
    s.storms = [alert("tor")];
    const load = heldShapes(s.source, { ahead: false });
    expect((await load()).missing).toEqual([]);
    s.listFails = true;
    for (const wait of [MIN, 10_000]) {
      await pass(wait);
      const r = await load();
      expect(r.missing).toBeNull();
      expect(ids(r)).toEqual(["tor"]); // these did load
    }
    s.stormsFail = true;
    await pass(MIN);
    expect((await load()).alerts).toEqual([]);
    s.listFails = false;
    await pass(MIN);
    expect(await load()).toMatchObject({ missing: [] });
  });

  it("shows what it has within 3 seconds when it starts", async () => {
    const s = services();
    s.out = [row("a")];
    s.takes.shapes = 10_000;
    const load = heldShapes(s.source, { ahead: false });
    const r = await timed(load);
    expect(r.took).toBeLessThanOrEqual(3_100);
    expect(r.missing).toEqual(["a"]);
  });
});
