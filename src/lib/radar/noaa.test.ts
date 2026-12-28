import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { valueFromColor } from "../pro/sample";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { echoIntensity } from "./nowcast";
import { noaaFrames, noaaLayerFor, noaaTileUrl } from "./noaa";
import { parseTimeDimension } from "./noaa-times";

describe("NOAA radar", () => {
  it("picks MRMS for the mosaic and super-res layers for NEXRAD sites", () => {
    expect(noaaLayerFor(null, "N0Q")?.layer).toBe("conus_bref_qcd");
    expect(noaaLayerFor("KTLX", "N0B")).toMatchObject({ workspace: "ktlx", layer: "ktlx_sr_bref" });
    expect(noaaLayerFor("KTLX", "N0G")?.layer).toBe("ktlx_sr_bvel");
    expect(noaaLayerFor("KTLX", "N0S")).toBeNull(); // storm-relative: IEM
    expect(noaaLayerFor("KTLX", "N1B")).toBeNull(); // higher tilt: IEM
    expect(noaaLayerFor("TOKC", "N0B")).toBeNull(); // TDWR: IEM
  });

  it("builds WMS tile templates", () => {
    const url = noaaTileUrl({ workspace: "conus", layer: "conus_bref_qcd" }, "2026-10-12T15:02:00.000Z");
    expect(url).toContain("/conus/ows?");
    expect(url).toContain("layers=conus_bref_qcd");
    expect(url).toContain("bbox={bbox-epsg-3857}");
    expect(url).toContain("time=2026-10-12T15%3A02%3A00.000Z");
  });

  it("parses list and interval time dimensions", () => {
    const list = `<Layer><Dimension name="time" default="current" units="ISO8601">2026-10-12T15:00:00.000Z,2026-10-12T15:02:00.000Z,2026-10-12T15:04:00.000Z</Dimension></Layer>`;
    expect(parseTimeDimension(list)).toEqual(["2026-10-12T15:00:00.000Z", "2026-10-12T15:02:00.000Z", "2026-10-12T15:04:00.000Z"]);
    const interval = `<Dimension name="time" units="ISO8601">2026-10-12T14:00:00Z/2026-10-12T15:00:00Z/PT10M</Dimension>`;
    expect(parseTimeDimension(interval)).toHaveLength(7);
    expect(parseTimeDimension("<nothing/>")).toEqual([]);
  });

  it("spreads frames over about the span, ending on the newest", () => {
    const times = Array.from({ length: 60 }, (_, i) => new Date(Date.parse("2026-10-12T13:00:00Z") + i * 120_000).toISOString());
    const frames = noaaFrames(noaaLayerFor(null, "N0Q")!, times, 12, 60 * 60_000);
    expect(frames).toHaveLength(12);
    expect(frames.at(-1)!.time).toBe(Date.parse(times.at(-1)!));
    const back = (frames.at(-1)!.time - frames[0]!.time) / 60_000;
    expect(back).toBeGreaterThan(50);
    expect(back).toBeLessThan(75);
    // The address asks for the scan the frame is named after.
    for (const f of frames) expect(new URL(f.tileUrl).searchParams.get("time")).toBe(new Date(f.time).toISOString());
  });
});

describe("NOAA's smaller pictures", () => {
  /** What the server answers per format; a missing one can't be reached. */
  const server = (answers: Record<string, { status: number; type: string }>) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const format = new URL(url).searchParams.get("format")!;
      asked.push(format);
      const a = answers[format];
      if (!a) throw new TypeError("Failed to fetch");
      return new Response("", { status: a.status, headers: { "content-type": a.type } });
    });
    return asked;
  };
  const PNG8 = { status: 200, type: "image/png; mode=8bit" };
  const PNG = { status: 200, type: "image/png" };
  /** GeoServer's answer to a format it doesn't have. */
  const ERROR_PAGE = { status: 200, type: "text/xml;charset=UTF-8" };
  const formatOf = (url: string) => new URL(url).searchParams.get("format");
  /** A fresh module: the check runs once per session. */
  const session = () => import("./noaa");

  beforeEach(() => void vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("uses them for reflectivity only, after one check per session", async () => {
    const asked = server({ "image/png8": PNG8, "image/png": PNG });
    const n = await session();
    expect(await n.noaaTilesUsable()).toBe(true);
    expect(await n.noaaTilesUsable()).toBe(true);
    expect(asked).toEqual(["image/png8"]);
    const format = (l: { workspace: string; layer: string }) => formatOf(n.noaaTileUrl(l, "2026-12-23T01:36:18.000Z"));
    expect(format(n.noaaLayerFor(null, "N0Q")!)).toBe("image/png8");
    expect(format(n.noaaLayerFor("KTLX", "N0B")!)).toBe("image/png8");
    for (const area of ["alaska", "hawaii", "carib", "guam"] as const) expect(format(n.noaaLayerFor(null, "N0Q", area)!)).toBe("image/png8");
    // More colours than a palette holds, or a strong wind's colour lost: full colour.
    expect(format(n.noaaLayerFor("KTLX", "N0G")!)).toBe("image/png");
    expect(format({ workspace: "conus", layer: "conus_cref_qcd" })).toBe("image/png");
    expect(format({ workspace: "conus", layer: "conus_neet_v18" })).toBe("image/png");
    const frames = n.noaaFrames(n.noaaLayerFor(null, "N0Q")!, ["2026-12-23T01:36:18.000Z"], 12, 3_600_000);
    expect(formatOf(frames[0]!.tileUrl)).toBe("image/png8");
  });

  it("asks each area's mosaic for its own times, and nothing beyond its edges", async () => {
    const n = await session();
    const [frame] = n.noaaFrames(n.noaaLayerFor(null, "N0Q", "guam")!, ["2026-12-24T00:48:54.000Z"], 12, 3_600_000);
    expect(frame).toMatchObject({ id: "noaa-guam_bref_qcd-2026-12-24T00:48:54.000Z", bounds: [140, 9, 150, 18] });
    expect(frame!.tileUrl).toMatch(/\/guam\/ows\?.*layers=guam_bref_qcd&.*time=2026-12-24T00%3A48%3A54/);
    expect(n.noaaFrames(n.noaaLayerFor(null, "N0Q")!, ["2026-12-24T00:48:05.000Z"], 12, 3_600_000)[0]).not.toHaveProperty("bounds");
  });

  it("goes back to the full pictures when the server refuses the small ones", async () => {
    for (const refusal of [ERROR_PAGE, { status: 400, type: "text/plain" }]) {
      vi.resetModules();
      const asked = server({ "image/png8": refusal, "image/png": PNG });
      const n = await session();
      expect(await n.noaaTilesUsable()).toBe(true);
      await n.noaaTilesUsable();
      expect(asked).toEqual(["image/png8", "image/png"]);
      expect(formatOf(n.noaaTileUrl(n.noaaLayerFor(null, "N0Q")!, "2026-12-23T01:36:18.000Z"))).toBe("image/png");
    }
  });

  it("asks anew, and past the browser's cache, when something else has failed: a kept picture knows nothing of the line", async () => {
    server({ "image/png8": PNG8 });
    const n = await session();
    expect(await n.noaaTilesUsable()).toBe(true);
    const how: (string | undefined)[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      how.push(init.cache);
      throw new TypeError("Failed to fetch");
    });
    expect(await n.noaaTilesUsable()).toBe(true);
    expect(await n.noaaTilesUsable(true)).toBe(false);
    expect(how).toEqual(["no-store"]);
    // What it knew of the small pictures holds: the loop that's on the map has them.
    expect(formatOf(n.noaaTileUrl(n.noaaLayerFor(null, "N0Q")!, "2026-12-23T01:36:18.000Z"))).toBe("image/png8");
    // Back again.
    server({ "image/png8": PNG8 });
    expect(await n.noaaTilesUsable()).toBe(true);
  });

  it("leaves NOAA alone when it can't be reached or sends no pictures at all", async () => {
    const unreachable = server({});
    expect(await (await session()).noaaTilesUsable()).toBe(false);
    expect(unreachable).toEqual(["image/png8"]); // not another 8 seconds
    vi.resetModules();
    server({ "image/png8": ERROR_PAGE, "image/png": ERROR_PAGE });
    expect(await (await session()).noaaTilesUsable()).toBe(false);
  });

  it("reads the same value from the colour the small pictures replace", () => {
    const before = [12, 159, 17] as const;
    const after = [12, 152, 16] as const;
    const dbz = (c: readonly [number, number, number]) => valueFromColor(c, NOAA_REFLECTIVITY.stops)!.value;
    expect(dbz(before)).toBeCloseTo(28.5, 0);
    expect(Math.abs(dbz(after) - dbz(before))).toBeLessThan(0.6);
    const [a, b] = echoIntensity([...before, 255, ...after, 255], 2, 1);
    expect(Math.abs(a! - b!)).toBeLessThan(0.01);
  });
});
