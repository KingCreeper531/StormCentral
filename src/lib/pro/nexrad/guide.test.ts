import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { guideIsUp, guideUrls, loadGuide, type Web } from "./guide";

const archive = "https://unidata-nexrad-level2.s3.amazonaws.com/2026/12/23/KVAX/KVAX20261223_220547_V06";
const time = Date.UTC(2026, 11, 23, 22, 5, 47);
const names = (volume: string, elevation: number, at = time) => guideUrls(volume, { time: at, elevation }).map((u) => u.replace("https://unidata-nexrad-level3.s3.amazonaws.com/", ""));

describe("where the weather service's velocity of a scan is", () => {
  it("is named after the radar, the tilt and the volume's start", () => {
    expect(names(archive, 0.48)).toEqual(["VAX_N0G_2026_12_23_22_05_47"]);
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
    expect(never.asked).toEqual([50, 60, 75, 100, 140, 200]);
    // A clock an hour slow doesn't make it wait an hour.
    const slow = web(time - 3_600_000, -Infinity);
    expect(await loadGuide(archive, tilt, slow.w)).not.toBeNull();
    expect(slow.asked[0]).toBeLessThan(-3600 + 211);
  });

  it("does without when there's no signal or the file is damaged", async () => {
    const { w } = web(time + 86_400_000, 0);
    expect(await loadGuide(archive, tilt, { ...w, get: () => Promise.reject(new TypeError("Failed to fetch")) })).toBeNull();
    expect(await loadGuide(archive, tilt, { ...w, get: async () => new Response(file.slice(0, 200)) })).toBeNull();
    expect(await loadGuide(archive, { time, elevation: 6 }, w)).toBeNull();
  });
});
