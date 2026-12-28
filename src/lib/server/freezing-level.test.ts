import { afterEach, describe, expect, it, vi } from "vitest";
import { HRRR_NX, HRRR_NY } from "../../../forecast-server/grid";
import { MISSING, type Packed } from "../../../forecast-server/grib2";
import { aboveGround, freezingLevelM } from "./freezing-level";

const field = (value: number, step = 1): Packed => ({ nx: HRRR_NX, ny: HRRR_NY, numbers: new Int32Array(HRRR_NX * HRRR_NY).fill(value), base: 0, step, scale: 1 });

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
});
