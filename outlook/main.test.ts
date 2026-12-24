import { afterEach, describe, expect, it, vi } from "vitest";
import { hrrr, radarLayer, runIsIn, Unavailable } from "./load";
import { afterFailure, published, TOO_LONG_MS } from "./main";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-24T06:00:00Z");
const at = (age: number) => {
  const run = now - age;
  const iso = (h: number) => new Date(run + h * HOUR).toISOString();
  return { v: 1 as const, run: iso(0), made: iso(1), radar: iso(1), from: iso(2), to: iso(7), areas: [] };
};
const missing = new Unavailable("no radar mosaic");

describe("a failed run", () => {
  it("ends quietly while data is missing at NOAA and the published outlook isn't old", () => {
    expect(afterFailure(missing, at(2 * HOUR), null, now)).toEqual({ fail: false, trouble: null });
    expect(afterFailure(missing, at(TOO_LONG_MS), null, now).fail).toBe(false);
  });

  it("fails once when nothing new has come for hours, not every hour", () => {
    const last = at(TOO_LONG_MS + 1);
    const first = afterFailure(missing, last, null, now);
    expect(first).toEqual({ fail: true, trouble: { since: last.run, kind: "data" } });
    expect(afterFailure(missing, last, first.trouble, now).fail).toBe(false);
    // The next outage is another one.
    expect(afterFailure(missing, at(TOO_LONG_MS + HOUR), first.trouble, now).fail).toBe(true);
  });

  it("fails at once, and once, for what a person has to fix", () => {
    const err = new Error("The radar mosaic's grid has changed");
    const first = afterFailure(err, at(HOUR), null, now);
    expect(first.fail).toBe(true);
    expect(afterFailure(err, at(HOUR), first.trouble, now).fail).toBe(false);
    expect(afterFailure(err, at(HOUR), { since: at(HOUR).run, kind: "data" }, now).fail).toBe(true);
    expect(afterFailure(missing, null, null, now)).toEqual({ fail: true, trouble: { since: "none", kind: "data" } });
  });

  it("counts a published file it can't read, or one from the future, as none", () => {
    expect(published(at(HOUR), now)?.run).toBe(at(HOUR).run);
    for (const raw of [null, {}, "x", { ...at(HOUR), areas: [null] }, at(-2 * HOUR)]) expect(published(raw, now)).toBeNull();
  });
});

describe("NOAA's files", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (of: (url: string, init?: RequestInit) => Response) => vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => of(url, init)));
  const run = new Date("2026-12-24T04:00:00Z");

  it("are complete only with hours 2 to 7, data and index", async () => {
    answer(() => new Response(null));
    expect(await runIsIn(run)).toBe(true);
    expect(vi.mocked(fetch).mock.calls.map(([u]) => /f(\d\d)\.grib2(\.idx)?$/.exec(String(u))![0]).sort()).toEqual([2, 3, 4, 5, 6, 7].flatMap((h) => [`f0${h}.grib2`, `f0${h}.grib2.idx`]));
    for (const gone of ["f03.grib2", "f06.grib2.idx"]) {
      answer((url) => new Response(null, { status: url.endsWith(gone) ? 404 : 200 }));
      expect(await runIsIn(run)).toBe(false);
    }
  });

  it("missing, lacking a field or an empty radar list are nothing to fix", async () => {
    answer(() => new Response("<ListBucketResult></ListBucketResult>"));
    await expect(radarLayer("MESH_Max_60min_00.50", run)).rejects.toBeInstanceOf(Unavailable);
    answer(() => new Response("1:0:d=2026122404:REFC:entire atmosphere:3 hour fcst:"));
    await expect(hrrr(run, 3, [{ idx: "CAPE:surface", name: "sbcape", how: "mean" }])).rejects.toBeInstanceOf(Unavailable);
  });

  it("answering 503 or cut short, three times, too", async () => {
    vi.useFakeTimers();
    try {
      for (const res of [() => new Response("busy", { status: 503 }), (url: string) => (url.endsWith(".idx") ? new Response("1:0:d:CAPE:surface:x\n2:100:d:CIN:surface:x") : new Response("short", { status: 206 }))]) {
        answer(res as (url: string) => Response);
        const got = hrrr(run, 3, [{ idx: "CAPE:surface", name: "sbcape", how: "mean" }]).catch((e: unknown) => e);
        await vi.advanceTimersByTimeAsync(20_000);
        expect(await got).toBeInstanceOf(Unavailable);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
