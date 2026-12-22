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

  it("still refuses a request without a place", async () => {
    expect((await get("lat=x&lon=1")).status).toBe(400);
  });
});
