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
    // Nor does the answer hang on a weather service that fails.
    warnings = () => Promise.reject(new Error("down"));
    expect(await count()).toBe(0);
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

  it("still refuses a request without a place", async () => {
    expect((await get("lat=x&lon=1")).status).toBe(400);
  });
});
