import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseLevel2Volume, recordSize, VOLUME_HEADER } from "./level2";
import { piecesToward, sectorOf, turnsNeeded } from "./sector";

describe("the part of a live volume that looks at a storm", () => {
  it("has each angle once, the first time", () => {
    // Two scans of the lowest angles for echo and wind, and the lowest again in between.
    expect(turnsNeeded([0.48, 0.48, 0.88, 0.88, 1.32, 0.48, 0.48, 1.8].map((angle) => ({ angle })))).toEqual([0, 2, 4, 7]);
  });
  it("leaves no direction of the storm out, wherever a turn begins", () => {
    for (const pieces of [3, 6])
      for (let from = 0; from < 360; from += 7)
        for (let az = 0; az < 360; az += 11) {
          const got = new Set(piecesToward(from, pieces, { az, half: 25 }));
          for (let d = -25; d <= 25; d += 5) expect(got.has(Math.floor(((((az + d - from) % 360) + 360) % 360) / (360 / pieces)))).toBe(true);
          expect(got.size).toBeLessThan(pieces + (pieces === 3 ? 1 : 0));
        }
    expect(piecesToward(123, 6, { az: 5, half: 180 })).toHaveLength(6);
  });
  it("is everything when the volume isn't as its scan pattern says", async () => {
    const file = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX_cut1_V06")));
    const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const ends: number[] = [];
    for (let p = VOLUME_HEADER; p + 4 <= file.length; ) ends.push((p = Math.min(file.length, p + 4 + recordSize(dv, p))));
    const pieces = ends.map((end, i) => file.slice(i ? ends[i - 1] : 0, end));
    const asked: string[] = [];
    const got = await sectorOf(pieces.map((_, i) => String(i)), async (u) => (asked.push(u), pieces[+u]!), "REF", { az: 90, half: 20 });
    expect(new Set(asked).size).toBe(pieces.length);
    expect(asked).toHaveLength(pieces.length);
    expect(got.sweeps.map((s) => [s.elevation, s.nRadials])).toEqual(parseLevel2Volume(file, "REF").sweeps.map((s) => [s.elevation, s.nRadials]));
  });
});
