import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hrrrFrames, hrrrTileUrl, type newestRun as Newest } from "./hrrr";
import { hrrrInit } from "./hrrr-when";

const NOW = Date.parse("2026-05-20T21:07:00Z");

describe("HRRR future radar", () => {
  it("uses the newest run that is safely processed", () => {
    expect(new Date(hrrrInit(NOW)).toISOString()).toBe("2026-05-20T19:00:00.000Z");
  });

  it("builds IEM tile URLs with 4-digit forecast minutes", () => {
    expect(hrrrTileUrl(Date.parse("2026-05-20T19:00:00Z"), 90)).toContain("hrrr::REFD-F0090-202605201900/{z}/{x}/{y}.png");
  });

  it("covers the next hours after the last scan, on the 15-minute grid", () => {
    const frames = hrrrFrames(Date.parse("2026-05-20T21:05:00Z"), NOW, 6);
    expect(frames).toHaveLength(12);
    expect(new Date(frames[0]!.time).toISOString()).toBe("2026-05-20T21:30:00.000Z");
    expect(new Date(frames.at(-1)!.time).toISOString()).toBe("2026-05-21T03:00:00.000Z");
    expect(frames.every((f) => f.forecast && /F\d{4}-/.test(f.tileUrl))).toBe(true);
    expect(frames[0]!.tileUrl).toContain("REFD-F0150-");
  });

  it("returns nothing when turned off", () => {
    expect(hrrrFrames(NOW, NOW, 0)).toEqual([]);
  });
});

describe("the run that's there", () => {
  const H = 3_600_000;
  const wanted = hrrrInit(NOW);
  let asked: string[] = [];
  /** Which runs IEM has, as hours before the wanted one, or what it does instead of answering. */
  let has: (back: number) => boolean | Error = () => true;
  let newestRun: typeof Newest;
  beforeEach(async () => {
    asked = [];
    has = () => true;
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      const [, d] = /-(\d{12})\//.exec(url)!;
      const init = Date.parse(`${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6, 8)}T${d!.slice(8, 10)}:00:00Z`);
      const it = has((wanted - init) / H);
      if (it instanceof Error) throw it;
      return it ? new Response("x", { headers: { "content-type": "image/png" } }) : new Response("Did not get image data back.", { status: 503, headers: { "content-type": "text/plain" } });
    });
    vi.resetModules();
    ({ newestRun } = await import("./hrrr"));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("is the wanted one after one question, and isn't asked for twice", async () => {
    expect(await newestRun(wanted)).toBe(wanted);
    expect(await newestRun(wanted)).toBe(wanted);
    expect(asked).toHaveLength(1);
    // As late in the run as the bar asks for within the hour.
    expect(asked[0]).toContain("REFD-F0540-202605201900/3/1/3.png");
  });

  it("is the newest that's there when IEM is late, and only newer ones are asked for after that", async () => {
    has = (back) => back >= 2;
    expect(await newestRun(wanted)).toBe(wanted - 2 * H);
    expect(asked).toHaveLength(3);
    expect(await newestRun(wanted)).toBe(wanted - 2 * H);
    expect(asked).toHaveLength(5);
    // The next hour's isn't there either, and then one more is.
    expect(await newestRun(wanted + H)).toBe(wanted - 2 * H);
    has = (back) => back >= 1;
    expect(await newestRun(wanted + H)).toBe(wanted - H);
  });

  it("is none when nothing recent is there, however good the last one was", async () => {
    has = (back) => back > 4;
    expect(await newestRun(wanted)).toBeNull();
    expect(asked).toHaveLength(5);
    has = () => true;
    expect(await newestRun(wanted)).toBe(wanted);
    has = () => false;
    expect(await newestRun(wanted + 5 * H)).toBeNull();
  });

  it("goes on after a run that takes too long, and stops asking when nobody answers", async () => {
    has = (back) => back > 0 || Object.assign(new Error("late"), { name: "TimeoutError" });
    expect(await newestRun(wanted)).toBe(wanted - H);
    has = () => new TypeError("Failed to fetch");
    asked = [];
    // The last one found still does.
    expect(await newestRun(wanted)).toBe(wanted - H);
    expect(asked).toHaveLength(1);
    await expect(newestRun(wanted + 9 * H)).rejects.toThrow("Failed to fetch");
    expect(asked).toHaveLength(2);
  });

  it("gives frames their own times from an older run, inside what it reaches", () => {
    const times = (init?: number) => hrrrFrames(NOW, NOW, 6, init).map((f) => f.time);
    expect(times(wanted - 4 * H)).toEqual(times());
    const last = hrrrFrames(NOW, NOW, 6, wanted - 4 * H).at(-1)!;
    expect(last.tileUrl).toContain("REFD-F0720-202605201500/");
    // The bar says from when it is, only then.
    expect(last.run).toBe(wanted - 4 * H);
    expect(hrrrFrames(NOW, NOW, 6).some((f) => "run" in f)).toBe(false);
  });
});
