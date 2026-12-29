import { afterEach, describe, expect, it, vi } from "vitest";
import { HRRR_NX, HRRR_NY } from "../../../forecast-server/grid";
import { MISSING, readGrib2, type Packed } from "../../../forecast-server/grib2";
import { aboveGround, fahrenheit, freezingLevelM } from "./freezing-level";

const field = (value: number, step = 1): Packed => ({ nx: HRRR_NX, ny: HRRR_NY, numbers: new Int32Array(HRRR_NX * HRRR_NY).fill(value), base: 0, step, scale: 1 });

vi.mock("../../../forecast-server/grib2", async (whole) => ({ ...(await whole<object>()), readGrib2: vi.fn() }));

describe("the freezing level", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is counted from the ground, never under it, and unknown where the file has none", () => {
    const zero = field(1500);
    zero.numbers[1] = 200;
    zero.numbers[2] = MISSING;
    const m = aboveGround(zero, field(300));
    expect([m[0], m[1], m[2]]).toEqual([1200, 0, NaN]);
    expect(() => aboveGround({ ...zero, nx: 3 }, field(300))).toThrow(/grid/);
  });

  it("has the temperature beside it in °F", () => {
    const air = field(27315, 1);
    air.scale = 0.01;
    air.numbers[1] = MISSING;
    expect(fahrenheit(air)[0]).toBeCloseTo(32, 3);
    expect(fahrenheit(air)[1]).toBeNaN();
  });

  it("is unknown outside the 48 states and when the HRRR can't be had, and then isn't asked for at every turn", async () => {
    const asked = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", asked);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await freezingLevelM(64.8, -147.7)).toBeNull();
    expect(asked).not.toHaveBeenCalled();
    expect(await freezingLevelM(40.5, -78.4)).toBeNull();
    const n = asked.mock.calls.length;
    expect(n).toBeGreaterThan(0);
    expect(await freezingLevelM(40.5, -78.4)).toBeNull();
    expect(asked).toHaveBeenCalledTimes(n);
  });

  it("hands out an older one at once while the newest hangs or fails, asks once, and says nothing of the air by one of more than two and a half hours", async () => {
    vi.resetModules();
    const { airF, freezingLevelM: level } = await import("./freezing-level");
    const began = Date.parse("2026-12-20T15:00:00Z");
    const min = 60_000;
    vi.mocked(readGrib2).mockImplementation(() => field(300));
    const index = ["HGT:0C isotherm", "HGT:surface", "TMP:2 m above ground"].map((l, i) => `${i + 1}:${i * 100}:d=2026122015:${l}:1 hour fcst:`).join("\n") + "\n4:300:d=2026122015:END:\n";
    const asked = vi.fn(async (url: string, o?: { headers?: { Range?: string } }) => new Response(url.endsWith(".idx") ? index : "x", { status: o?.headers?.Range ? 206 : 200 }));
    vi.stubGlobal("fetch", asked);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await airF(40.5, -78.4, began + 60 * min)).not.toBeNull();
    // The newest hangs: nobody waits.
    asked.mockImplementation(() => new Promise(() => {}));
    asked.mockClear();
    const t = performance.now();
    expect(await airF(40.5, -78.4, began + 120 * min)).not.toBeNull();
    expect(await airF(40.5, -78.4, began + 149 * min)).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(1_000);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(await airF(40.5, -78.4, began + 151 * min)).toBeNull();
    expect(await level(40.5, -78.4, began + 235 * min)).not.toBeNull();
    expect(await level(40.5, -78.4, began + 241 * min)).toBeNull();
  }, 15_000);
});
