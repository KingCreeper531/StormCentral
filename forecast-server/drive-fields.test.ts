import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DRIVE_FIELDS, FIELDS, HRRR_FIELDS } from "./fields";
import { keptSquares, POINTS } from "./grid";
import { packSquare } from "./load";
import { Run } from "./store";

const dir = mkdtempSync(path.join(tmpdir(), "forecast-drive-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A field that has the same value everywhere. */
function field(folder: string, id: string, value: number) {
  const n = keptSquares().length;
  const square = packSquare(new Int16Array(POINTS).fill(value), 1);
  const starts = Uint32Array.from({ length: n + 1 }, (_, k) => (n + 1) * 4 + k * square.length);
  writeFileSync(path.join(folder, id), Buffer.concat([Buffer.from(starts.buffer), ...Array.from({ length: n }, () => square)]));
  return { id, unit: 1, hours: [1] };
}

describe("the fields only a drive needs", () => {
  it("are marked, and none of a place's forecast is", () => {
    expect(DRIVE_FIELDS.every((f) => f.drive)).toBe(true);
    expect([...FIELDS, ...HRRR_FIELDS].some((f) => f.drive)).toBe(false);
  });

  it("aren't opened or read for a place's forecast, and a run without them does for a drive", async () => {
    const run = path.join(dir, "2026122406");
    mkdirSync(run);
    const [temp, chance] = [field(run, "temp", 7), { ...field(run, "snow-chance", 60), drive: true }];
    const say = (fields: object[]) => writeFileSync(path.join(run, "run.json"), JSON.stringify({ began: 0, loaded: 0, fields }));
    const ids = async (drives: boolean) => {
      const open = await Run.open(run, drives);
      // In the order the files were read, which is any.
      const got = [...(await open.at(39.74, -104.99))!].map(([id, steps]) => [id, steps.get(1)] as const).sort(([a], [b]) => b.localeCompare(a));
      await open.close();
      return got;
    };
    say([temp, chance]);
    expect(await ids(false)).toEqual([["temp", 7]]);
    expect(await ids(true)).toEqual([["temp", 7], ["snow-chance", 60]]);
    // One that is broken is none of the forecast's business.
    writeFileSync(path.join(run, "snow-chance"), "cut");
    expect(await ids(false)).toEqual([["temp", 7]]);
    say([temp]);
    expect(await ids(true)).toEqual([["temp", 7]]);
  });
});
