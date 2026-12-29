import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import type { StormEtaResponse } from "@/lib/storm-eta";

const HOME = { lat: 35.2226, lon: -97.4395 };
const SCAN = "2023-04-20T00:27:00Z";
const base = { radar: "TLX", time: SCAN, meso: 9, tvs: "TVS", maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66 };
const passing = { ...base, id: "TLX-H1", stormId: "H1", lat: 35.075, lon: -97.648, motion: { fromDeg: 256, speedKt: 26 } } as unknown as StormCell;
const arriving = { ...base, id: "TLX-A0", stormId: "A0", ...destination(HOME, 270, 17), motion: { fromDeg: 270, speedKt: 26 } } as unknown as StormCell;
let cells: StormCell[] = [];

vi.mock("@/lib/feeds/storm-cells", () => ({ stormCellsFeed: { load: async () => ({ cells, updated: SCAN }) } }));

let warnings: () => Promise<{ alerts: object[]; updated: string }> = async () => ({ alerts: [], updated: SCAN });
const asked = vi.fn(() => warnings());
vi.mock("@/lib/feeds/alerts", () => ({ national: () => asked() }));

let canada: () => Promise<{ alerts: object[]; failed: string[] }> = async () => ({ alerts: [], failed: [] });
const askedCanada = vi.fn((sp: URLSearchParams) => (void sp, canada()));
vi.mock("@/lib/feeds/hazards", () => ({ hazardsFeed: { load: (sp: URLSearchParams) => askedCanada(sp) } }));

let freezing: number | null = null;
let flash: boolean | null = null;
let air: number | null = null;
let slow = false;
const given = <T>(v: T) => (slow ? new Promise<T>(() => {}) : Promise.resolve(v));
vi.mock("@/lib/server/freezing-level", () => ({ freezingLevelM: () => given(freezing), airF: () => given(air) }));
vi.mock("@/lib/server/glm", () => ({ glmNear: () => given(flash) }));

const get = async (q: string) => {
  const { GET } = await import("./route");
  return GET(new Request(`https://example.test/api/storm-eta?${q}`));
};

describe("GET /api/storm-eta", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.parse(SCAN) + 60_000, toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("lists a storm that only passes apart from the arriving ones", async () => {
    cells = [passing, arriving];
    const body = (await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse;
    expect(body.storms.map((s) => s.id)).toEqual(["TLX-A0"]);
    expect(body.passing!.map((s) => s.id)).toEqual(["TLX-H1"]);
    expect(body.updated).toBe(SCAN);
  });

  it("gives older apps an empty list, so no arrival alert, when storms only pass", async () => {
    cells = [passing];
    const body = (await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse;
    expect(body.storms).toEqual([]);
    expect(body.passing).toHaveLength(1);
  });

  it("tells a weak rotation to no app, old or new, unless an official warning holds at the storm", async () => {
    cells = [{ ...arriving, maxDbz: 34, maxHailIn: 0, severeHailProb: 0 }];
    const count = async () => ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms.length;
    expect(await count()).toBe(0);
    const { lat, lon } = arriving;
    const box = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.1]].map(([x, y]) => [lon + x!, lat + y!]);
    warnings = async () => ({ alerts: [{ event: "Tornado Warning", geometry: { type: "Polygon", coordinates: [box] }, source: "nws", ends: "2023-04-20T01:00:00Z", expires: "2023-04-20T01:00:00Z" }], updated: SCAN });
    expect(await count()).toBe(1);
    // Nor does the answer hang on a weather service that fails: then it has a line, for it may be inside one, and the next answer comes soon.
    warnings = () => Promise.reject(new Error("down"));
    const res = await get(`lat=${HOME.lat}&lon=${HOME.lon}`);
    expect(res.headers.get("cache-control")).toContain("15");
    const body = (await res.json()) as StormEtaResponse;
    expect([body.storms.length, body.turning?.length]).toEqual([0, 1]);
    asked.mockClear();
    // One without rotation has nothing to ask.
    cells = [{ ...arriving, tvs: null, meso: null }];
    expect(await count()).toBe(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it("says that no warning holds at a rotating storm only when it knows", async () => {
    cells = [{ ...arriving, topKft: 45 }];
    const unwarned = async () => ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms[0]!.unwarned;
    warnings = async () => ({ alerts: [], updated: SCAN });
    expect(await unwarned()).toBe(true);
    warnings = async () => ({ alerts: [], updated: "2023-04-20T00:20:00Z" });
    expect(await unwarned()).toBeUndefined();
    warnings = () => Promise.reject(new Error("down"));
    expect(await unwarned()).toBeUndefined();
  });

  it("asks Canada's warnings as well where a storm can come from there, and only there", async () => {
    const detroit = { lat: 42.35, lon: -83.2 };
    const storm = { ...arriving, ...destination(detroit, 90, 17), motion: { fromDeg: 90, speedKt: 26 }, maxDbz: 34, maxHailIn: 0, severeHailProb: 0 } as unknown as StormCell;
    const near = async () => (await (await get(`lat=${detroit.lat}&lon=${detroit.lon}`)).json()) as StormEtaResponse;
    warnings = async () => ({ alerts: [], updated: SCAN });
    cells = [storm];
    expect((await near()).storms).toHaveLength(0);
    const ring = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.1]].map(([x, y]) => [storm.lon + x!, storm.lat + y!]);
    canada = async () => ({ alerts: [{ event: "Tornado Warning", geometry: { type: "Polygon", coordinates: [ring] }, source: "eccc", ends: null, expires: "2023-04-20T01:00:00Z" }], failed: [] });
    expect((await near()).storms).toHaveLength(1);
    expect(askedCanada.mock.lastCall![0].get("sources")).toBe("eccc");
    canada = async () => ({ alerts: [], failed: ["eccc"] });
    expect((await near()).turning).toHaveLength(1);
    askedCanada.mockClear();
    cells = [arriving];
    await get(`lat=${HOME.lat}&lon=${HOME.lon}`);
    expect(askedCanada).not.toHaveBeenCalled();
  });

  it("marks an ordinary storm for the notifications, but not in a warning, nor while that isn't known", async () => {
    cells = [{ ...arriving, tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 55 }];
    const only = async () => ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms[0]!.onlyRain;
    warnings = async () => ({ alerts: [], updated: SCAN });
    expect(await only()).toBe(true);
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => [HOME.lon + x!, HOME.lat + y!]);
    warnings = async () => ({ alerts: [{ event: "Severe Thunderstorm Warning", geometry: { type: "Polygon", coordinates: [ring] }, source: "nws", ends: null, expires: "2023-04-20T01:00:00Z" }], updated: SCAN });
    expect(await only()).toBeUndefined();
    warnings = () => Promise.reject(new Error("down"));
    expect(await only()).toBeUndefined();
  });

  it("marks a storm that turns but is told for its rain or hail, for the notifications", async () => {
    warnings = async () => ({ alerts: [], updated: SCAN });
    cells = [{ ...arriving, tvs: null, maxDbz: 52, topKft: 20 }];
    const body = (await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse;
    expect(body.storms[0]).toMatchObject({ id: "TLX-A0", tvs: null, meso: null, turns: true });
    expect(body.turning).toHaveLength(1);
    cells = [arriving];
    expect(((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms[0]!.turns).toBeUndefined();
  });

  it("holds back the notification of what is most likely only rain, and in the cold calls it rain or snow instead, only when all of it is known", async () => {
    const rain = { ...arriving, tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 52, vil: 4 };
    const said = async (...list: object[]) => {
      cells = list as StormCell[];
      return ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms.map((s) => [s.echo && "echo", s.quiet && "quiet"].filter(Boolean).join(" ") || "storm").join();
    };
    warnings = async () => ({ alerts: [], updated: SCAN });
    [air, flash] = [41, false];
    expect(await said(rain)).toBe("echo");
    expect(await said({ ...rain, vil: 7 })).toBe("storm");
    air = 50;
    expect([await said(rain), await said({ ...rain, vil: 7 })]).toEqual(["quiet", "quiet"]);
    for (const more of [{ vil: 10 }, { vil: null }, { maxHailIn: 0.5 }, { severeHailProb: 30 }, { tvs: "TVS" }, { hailProb: null, maxHailIn: null, severeHailProb: null, maxDbz: 57, rangeKm: 300 }]) expect(await said({ ...rain, ...more }), JSON.stringify(more)).toBe("storm");
    air = null;
    expect(await said(rain)).toBe("storm");
    air = 41;
    for (const seen of [true, null]) {
      flash = seen;
      expect(await said(rain)).toBe("storm");
    }
    flash = false;
    warnings = () => Promise.reject(new Error("down"));
    expect(await said(rain)).toBe("storm");
    // Five of them don't keep a storm behind them from its notification.
    warnings = async () => ({ alerts: [], updated: SCAN });
    const row = Array.from({ length: 6 }, (_, i) => ({ ...rain, id: `TLX-B${i}`, stormId: `B${i}`, ...destination(HOME, 270, 10 + 5 * i), vil: i < 5 ? 4 : 30 }));
    air = 60;
    expect(await said(...row)).toBe("quiet,quiet,quiet,quiet,quiet,storm");
    // Nor do fourteen.
    const many = Array.from({ length: 15 }, (_, i) => ({ ...rain, id: `TLX-M${i}`, stormId: `M${i}`, ...destination(HOME, 270 + (i % 3), 6 + 2.4 * i), vil: i < 14 ? 4 : 30 }));
    expect(await said(...many)).toBe("quiet,quiet,quiet,quiet,quiet,storm");
    [air, flash] = [null, null];
  });

  it("waits three seconds for the lightning and the air together, beside the warnings, and then keeps the word", async () => {
    vi.useFakeTimers({ now: Date.parse(SCAN) + 60_000 });
    cells = [{ ...arriving, tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 52, vil: 4 }, { ...arriving, ...HOME, id: "TLX-O1", stormId: "O1", tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, maxDbz: 52, topKft: 11, motion: null } as unknown as StormCell];
    warnings = () => new Promise((done) => setTimeout(() => done({ alerts: [], updated: SCAN }), 2_900));
    slow = true;
    const answer = get(`lat=${HOME.lat}&lon=${HOME.lon}`);
    let there = false;
    void answer.then(() => (there = true));
    await vi.advanceTimersByTimeAsync(3_050);
    slow = false;
    expect(there).toBe(true);
    const body = (await (await answer).json()) as StormEtaResponse;
    expect(body.overRain).toBeUndefined();
    expect(body.storms.some((s) => s.quiet || s.echo)).toBe(false);
  });

  it("still refuses a request without a place", async () => {
    expect((await get("lat=x&lon=1")).status).toBe(400);
  });

  it("takes the word storm from a strong echo only when all of it is known: low top, cold, no lightning, no warning", async () => {
    const echo = { id: "TLX-E1", stormId: "E1", radar: "TLX", time: SCAN, ...HOME, meso: null, tvs: null, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 52, topKft: 11, motion: null } as unknown as StormCell;
    const rain = async () => ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).overRain;
    cells = [echo];
    warnings = async () => ({ alerts: [], updated: SCAN });
    [freezing, flash] = [600, false];
    expect(await rain()).toBe(true);
    for (const [f, l] of [[null, false], [600, null], [600, true], [2500, false]] as const) {
      [freezing, flash] = [f, l];
      expect(await rain(), `${f} ${l}`).toBeUndefined();
    }
    [freezing, flash] = [600, false];
    cells = [{ ...echo, topKft: 22 }];
    expect(await rain()).toBeUndefined();
    cells = [echo];
    warnings = () => Promise.reject(new Error("down"));
    expect(await rain()).toBeUndefined();
    const box = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.1]].map(([x, y]) => [HOME.lon + x!, HOME.lat + y!]);
    warnings = async () => ({ alerts: [{ event: "Severe Thunderstorm Warning", geometry: { type: "Polygon", coordinates: [box] }, source: "nws", ends: "2023-04-20T01:00:00Z", expires: "2023-04-20T01:00:00Z" }], updated: SCAN });
    expect(await rain()).toBeUndefined();
  });

  it("says of what is within 10 miles that it's mere rain only by the list and without lightning, beside winter rain on its way", async () => {
    const plain = { tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 52, vil: 3, topKft: 11 };
    const echo = { ...arriving, ...plain } as StormCell;
    const beside = { ...echo, id: "TLX-E1", stormId: "E1", ...destination(HOME, 90, 11), motion: { fromDeg: 270, speedKt: 26 } } as StormCell;
    const near = async () => {
      const { near, nearRain, storms } = (await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse;
      return [near, nearRain, !!storms[0]?.echo];
    };
    [air, flash] = [35, false];
    warnings = async () => ({ alerts: [], updated: SCAN });
    cells = [echo, beside];
    expect(await near()).toEqual([true, true, true]);
    // Hail, rotation, a high top, or a radar that says nothing of them: also when it moves away.
    for (const more of [{ maxHailIn: 1.5 }, { tvs: "TVS" }, { topKft: 30 }, { maxHailIn: null }]) {
      cells = [echo, { ...beside, ...more } as StormCell];
      expect(await near(), JSON.stringify(more)).toEqual([true, undefined, true]);
    }
    // Without winter rain on its way it decides nothing.
    air = 70;
    cells = [echo, beside];
    expect(await near()).toEqual([true, undefined, false]);
    [air, flash] = [35, null];
    expect((await near())[1]).toBeUndefined();
    [air, flash] = [null, null];
  });

  it("never lets five weak ones hide a strong one behind them, from the page or the notifications", async () => {
    warnings = async () => ({ alerts: [], updated: SCAN });
    [air, flash] = [40, false];
    const one = (k: number, o: object = {}) => ({ ...arriving, id: `TLX-W${k}`, stormId: `W${k}`, ...destination(HOME, 270, 10 + 6 * k), tvs: null, meso: 3, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 48, vil: 3, topKft: 11, ...o }) as unknown as StormCell;
    const listed = async () => ((await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse).storms.map((s) => `${s.id.slice(4)}${s.echo ? " echo" : ""}`);
    const five = [0, 1, 2, 3, 4].map((k) => one(k));
    // Heavy rain of 60 dBZ, the same with small hail, and one as strong as the bright bands before it, but with much more in it.
    for (const strong of [{ maxDbz: 60, meso: null, vil: 35, topKft: 32 }, { maxDbz: 60, meso: null, vil: 40, maxHailIn: 0.75, hailProb: 80, topKft: 35 }, { vil: 30, topKft: 30 }]) {
      cells = [...five, one(5, strong)];
      expect(await listed(), JSON.stringify(strong)).toContain("W5");
    }
    cells = [...five, one(5)];
    expect(await listed()).toHaveLength(5);
    [air, flash] = [null, null];
  });

  it("calls all on its way weak rain only when what the list leaves out is, too", async () => {
    warnings = async () => ({ alerts: [], updated: SCAN });
    const weak = (k: number, o: object = {}) => ({ ...arriving, id: `TLX-W${k}`, stormId: `W${k}`, ...destination(HOME, 270, 10 + 6 * k), tvs: null, meso: 3, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 41, vil: 2, topKft: 11, ...o }) as unknown as StormCell;
    const asks = async () => {
      const { weak, storms } = (await (await get(`lat=${HOME.lat}&lon=${HOME.lon}`)).json()) as StormEtaResponse;
      return [weak, storms.length, Math.max(...storms.map((s) => s.maxDbz ?? 0))];
    };
    const six = [0, 1, 2, 3, 4, 5].map((k) => weak(k));
    cells = six;
    expect(await asks()).toEqual([true, 5, 41]);
    // One of 57 dBZ behind them, which is told as well.
    cells = [...six, weak(6, { maxDbz: 57, meso: null })];
    expect(await asks()).toEqual([undefined, 6, 57]);
    // One of 48 dBZ 7 miles off that goes away, though it's mere rain by the list.
    cells = [...six, weak(7, { ...destination(HOME, 90, 11), maxDbz: 48, meso: 1 })];
    expect((await asks())[0]).toBeUndefined();
    // In summer nobody can say so by the count.
    vi.setSystemTime(Date.parse("2023-07-20T00:28:00Z"));
    cells = six.map((c) => ({ ...c, time: "2023-07-20T00:27:00Z" }) as StormCell);
    expect((await asks())[0]).toBeUndefined();
    vi.setSystemTime(Date.parse(SCAN) + 60_000);
    cells = six;
    expect((await asks())[0]).toBe(true);
    cells = [weak(0, { maxDbz: 46 })];
    expect((await asks())[0]).toBeUndefined();
  });
});
