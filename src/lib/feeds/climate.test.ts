import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http";
import { climateFeed } from "./climate";
import { setUpstreamTransport } from "./upstream";

/** Every ACIS answer takes a second here. */
const WAIT = 1_000;

interface Ask {
  endpoint: string;
  sid?: string;
  records: boolean;
}
let asked: Ask[] = [];

const station = (faa: string, lon: number) => ({ name: `${faa} AIRPORT`, sids: [`${faa}1 2`, `${faa} 3`], ll: [lon, 35], valid_daterange: [["1950-01-01", "2026-12-20"]] });

/** `threads`: the airports ACIS has a joined-up city record for. */
function acis(threads: string[], stations = [station("AAA", -97), station("BBB", -97.1), station("CCC", -97.2)]) {
  asked = [];
  setUpstreamTransport(async (url) => {
    const u = new URL(url);
    const params = JSON.parse(u.searchParams.get("params")!) as { sid?: string; elems: unknown };
    const ask = { endpoint: u.pathname.slice(1), sid: params.sid, records: JSON.stringify(params.elems).includes("smry") };
    asked.push(ask);
    await new Promise((r) => setTimeout(r, WAIT));
    if (ask.endpoint === "StnMeta") return { meta: stations };
    if (ask.sid!.endsWith("thr") && !threads.includes(ask.sid!.slice(0, 3))) return { error: "Unknown sid" };
    if (ask.records) return { meta: { name: `${ask.sid} Area`, valid_daterange: [["1890-01-01", "2026-12-20"]] }, smry: [[["100", "1980-01-01"]], [["-5", "1911-01-01"]], [["2.00", "1950-01-01"]]] };
    return { data: [["2024-01-01", "50.0", "30.0", "0.05"]] };
  });
}

async function timed<T>(p: Promise<T>): Promise<[T, number]> {
  const from = Date.now();
  let done = 0;
  void p.then(
    () => (done = Date.now()),
    () => (done = Date.now()),
  );
  while (!done) await vi.advanceTimersByTimeAsync(100);
  return [await p, done - from];
}
const at = (lat: number, lon: number) => new URLSearchParams({ lat: String(lat), lon: String(lon) });

// A new day for each test, so nothing kept from the one before counts.
let day = Date.UTC(2026, 11, 22);
beforeEach(() => vi.useFakeTimers({ now: (day += 60 * 86_400_000) }));
afterEach(() => {
  setUpstreamTransport(async () => ({}));
  vi.useRealTimers();
});
const recent = (s: ReturnType<typeof station>) => ({ ...s, valid_daterange: [["1950-01-01", new Date(day).toISOString().slice(0, 10)]] });

describe("climateFeed", () => {
  it("reads a city's records and normals together", async () => {
    acis(["AAA"], [recent(station("AAA", -97))]);
    const [c, ms] = await timed(climateFeed.load(at(35, -97)));
    expect(c.station).toBe("AAAthr Area");
    expect([c.recHi[0], c.recHiYear[0], c.hi[0]]).toEqual([37.8, 1980, 10]);
    expect(asked).toHaveLength(3);
    expect(ms).toBeLessThan(2 * WAIT + 200);
  });

  it("tries the other airports together when the nearest has no city record", async () => {
    acis(["CCC"], ["AAA", "BBB", "CCC"].map((f, i) => recent(station(f, -97 - i / 10))));
    const [c, ms] = await timed(climateFeed.load(at(35, -97)));
    expect(c.station).toBe("CCCthr Area");
    expect(ms).toBeLessThan(3 * WAIT + 200);
  });

  it("uses the station's own record when no airport has a city record", async () => {
    acis([], [recent(station("AAA", -97))]);
    const [c] = await timed(climateFeed.load(at(35, -97)));
    expect(c.station).toBe("Aaa Airport");
    expect(asked.filter((a) => a.sid === "AAA1")).toHaveLength(2);
  });

  it("shares a city's record between the places around it, each with its own distance", async () => {
    acis(["AAA"], [recent(station("AAA", -97))]);
    const [a] = await timed(climateFeed.load(at(35, -97)));
    const [b, ms] = await timed(climateFeed.load(at(35.25, -97)));
    expect(asked.map((x) => x.endpoint)).toEqual(["StnMeta", "StnData", "StnData", "StnMeta"]);
    expect(ms).toBeLessThan(WAIT + 200);
    expect(b.recHi).toEqual(a.recHi);
    expect(b.distanceKm).toBeGreaterThan(a.distanceKm + 20);
  });

  it("asks again next time when ACIS was down", async () => {
    acis(["AAA"], [recent(station("AAA", -97))]);
    const up = asked;
    setUpstreamTransport(async () => {
      throw new HttpError("busy", 400);
    });
    await expect(timed(climateFeed.load(at(35, -97)))).rejects.toThrow("busy");
    acis(["AAA"], [recent(station("AAA", -97))]);
    expect((await timed(climateFeed.load(at(35, -97))))[0].station).toBe("AAAthr Area");
    expect(up).toEqual([]);
  });
});
