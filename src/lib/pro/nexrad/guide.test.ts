import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { guideIsUp, guideUrls, loadGuide, type Web } from "./guide";

const archive = "https://unidata-nexrad-level2.s3.amazonaws.com/2026/12/23/KVAX/KVAX20261223_220547_V06";
const time = Date.UTC(2026, 11, 23, 22, 5, 47);
const names = (volume: string, elevation: number, at = time) => guideUrls(volume, { time: at, elevation }).map((u) => u.replace("https://unidata-nexrad-level3.s3.amazonaws.com/", ""));

describe("where the weather service's velocity of a scan is", () => {
  it("is named after the radar, the tilt and the volume's start", () => {
    expect(names(archive, 0.48)).toEqual(["VAX_N0G_2026_12_23_22_05_47"]);
    // Some radars look lower.
    expect(names(archive.replaceAll("KVAX", "KBUF"), 0.31)).toEqual(["BUF_NZG_2026_12_23_22_05_47"]);
    expect(names(archive.replaceAll("KVAX", "KBMX"), 0.4)).toEqual(["BMX_NZG_2026_12_23_22_05_47"]);
    expect(names(archive, 0.88)).toEqual(["VAX_NAG_2026_12_23_22_05_47"]);
    expect(names(archive, 1.32)).toEqual(["VAX_N1G_2026_12_23_22_05_47"]);
    expect(names(archive, 1.8)).toEqual(["VAX_NBU_2026_12_23_22_05_47"]);
    expect(names(archive, 2.42)).toEqual(["VAX_N2U_2026_12_23_22_05_47"]);
    expect(names(archive, 3.12)).toEqual(["VAX_N3U_2026_12_23_22_05_47"]);
    // The start's milliseconds aren't in the name; real-time chunks have the same radar in theirs.
    expect(names("https://unidata-nexrad-level2-chunks.s3.amazonaws.com/TJUA/893/20261223-220552-001-S", 0.5, time + 700)).toEqual(["JUA_N0G_2026_12_23_22_05_47"]);
  });

  it("was one degree wide before 2022, and is nowhere for high tilts and before 2020", () => {
    expect(names(archive, 0.5, Date.UTC(2021, 11, 11, 5))).toEqual(["VAX_N0U_2021_12_11_05_00_00"]);
    expect(names(archive, 0.5, Date.UTC(2022, 2, 5, 23))).toEqual(["VAX_N0G_2022_03_05_23_00_00", "VAX_N0U_2022_03_05_23_00_00"]);
    expect(names(archive, 0.5, Date.UTC(2019, 2, 3, 20))).toEqual([]);
    expect(names(archive, 4)).toEqual([]);
    expect(names("volume.ar2v", 0.5)).toEqual([]);
    expect(names(archive, 0.5, NaN)).toEqual([]);
  });
});

describe("whether it should be up", () => {
  it("knows how long each tilt takes", () => {
    const up = (elevation: number, seconds: number, at = time) => guideIsUp(archive, { time: at, elevation }, at + seconds * 1000);
    expect([up(0.5, 30), up(0.5, 60), up(1.3, 60), up(1.3, 130)]).toEqual([false, true, false, true]);
    expect(up(0.5, 9e6, Date.UTC(2019, 1, 27))).toBe(false);
    expect(up(6.4, 9e6)).toBe(false);
  });
});

describe("getting it", () => {
  const file = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "TLX_N0C_2026_10_19_15_52_10")));
  /** A network where the file comes `there` seconds after the scan began (never: Infinity), on a clock that only moves by waiting. */
  function web(now: number, there: number) {
    const asked: number[] = [];
    let clock = now;
    const w: Web = {
      now: () => clock,
      wait: async (ms) => void (clock += ms),
      get: async () => {
        asked.push(Math.round((clock - time) / 1000));
        return clock - time >= there * 1000 ? new Response(file) : new Response("", { status: 404 });
      },
    };
    return { w, asked };
  }
  const tilt = { time, elevation: 0.5 };

  it("asks once for an old scan", async () => {
    const day = web(time + 86_400_000, 0);
    expect((await loadGuide(archive, tilt, day.w))?.nRadials).toBe(360);
    expect(day.asked).toHaveLength(1);
    const never = web(time + 86_400_000, Infinity);
    expect(await loadGuide(archive, tilt, never.w)).toBeNull();
    expect(never.asked).toHaveLength(1);
  });

  it("doesn't ask before it can be there, then a few times, and gives up", async () => {
    const live = web(time + 30_000, 72);
    expect(await loadGuide(archive, tilt, live.w)).not.toBeNull();
    expect(live.asked).toEqual([50, 60, 75]);
    const never = web(time + 30_000, Infinity);
    expect(await loadGuide(archive, tilt, never.w)).toBeNull();
    expect(never.asked).toEqual([50, 60, 75, 100, 140, 200, 260]);
    // A clock an hour slow doesn't make it wait an hour.
    const slow = web(time - 3_600_000, -Infinity);
    expect(await loadGuide(archive, tilt, slow.w)).not.toBeNull();
    expect(slow.asked[0]).toBeLessThan(-3600 + 211);
    const slower = web(time - 3_600_000, Infinity);
    expect(await loadGuide(archive, tilt, slower.w)).toBeNull();
    expect(slower.asked).toHaveLength(7);
  });

  it("waits longer for a high tilt, which a slow scan pattern only gets to after minutes", async () => {
    const high = web(time + 30_000, 590);
    expect(await loadGuide(archive, { time, elevation: 3.1 }, high.w)).not.toBeNull();
    expect(high.asked[0]).toBe(210);
    expect(high.asked.at(-1)).toBeLessThan(660);
  });

  it("asks a few times without a signal or for a damaged file, and then says that it couldn't find out", async () => {
    for (const get of [() => Promise.reject(new TypeError("Failed to fetch")), async () => new Response(file.slice(0, 200)), async () => new Response("", { status: 503 })]) {
      const { w } = web(time + 86_400_000, 0);
      let asked = 0;
      await expect(loadGuide(archive, tilt, { ...w, get: () => (asked++, get()) })).rejects.toThrow();
      expect(asked).toBe(4);
      // The signal is back.
      expect(await loadGuide(archive, tilt, { ...w, get: (url) => (asked++ < 6 ? get() : w.get(url)) })).not.toBeNull();
    }
    expect(await loadGuide(archive, { time, elevation: 6 }, web(time, 0).w)).toBeNull();
  });

  it("gives up a request that hangs", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal("fetch", async (_: string, o?: RequestInit) => (signals.push(o?.signal), new Response(file)));
    await loadGuide(archive, { time: Date.UTC(2024, 4, 7), elevation: 0.5 });
    expect(signals).toEqual([expect.any(AbortSignal)]);
    vi.unstubAllGlobals();
  });
});
