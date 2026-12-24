import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LSR_HOURS } from "@/lib/early";
import { GET } from "./route";

const START = Date.UTC(2026, 4, 6, 20);
/** One of IEM's reports, `n` minutes after the start. */
const filed = (n: number) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [-97 - n / 100, 35] },
  properties: { valid: new Date(START + n * 60_000 - 3_600_000).toISOString(), type: "H", typetext: "HAIL", magnitude: 1, city: `Place ${n}`, st: "OK", wfo: "OUN" },
});
const ask = async (query: string) => (await GET(new Request(`https://x/api/storm-reports?${query}`))).json();

describe("GET /api/storm-reports", () => {
  let features: object[];
  beforeEach(() => {
    vi.useFakeTimers({ now: START, toFake: ["Date"] });
    features = Array.from({ length: 30 }, (_, i) => filed(i));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ type: "FeatureCollection", features })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends Radar only what's new, however many other lists are asked for in between", async () => {
    const first = await ask(`hours=${LSR_HOURS}`);
    let version = first.version;
    expect([typeof version, first.reports.length]).toEqual(["string", 30]);
    for (let round = 0; round < 4; round++) {
      for (let h = 1; h <= 24; h++) if (h !== LSR_HOURS) expect((await ask(`hours=${h}`)).version).toBeUndefined();
      vi.setSystemTime(Date.now() + 121_000);
      features.push(filed(40 + round));
      const answer = await ask(`hours=${LSR_HOURS}&have=${version}`);
      expect([answer.since, answer.changed?.length, answer.count]).toEqual([version, 1, 31 + round]);
      version = answer.version;
    }
  });

  it("gives the lists of a place, of the past and on Vercel no version", async () => {
    for (const q of ["&lat=35&lon=-97", "&end=2026-05-01T00:00:00Z"]) expect((await ask(`hours=${LSR_HOURS}${q}`)).version).toBeUndefined();
    vi.stubEnv("VERCEL", "1");
    expect((await ask(`hours=${LSR_HOURS}`)).version).toBeUndefined();
  });
});
