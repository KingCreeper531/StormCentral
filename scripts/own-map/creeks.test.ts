import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Cell } from "../../src/lib/own-map/cells";
import { readTile, writeTile, type Feature, type Props } from "../../src/lib/own-map/mvt";
import { tileId } from "../../src/lib/own-map/pmtiles";
import { linesOf, shapeOf } from "../../src/lib/own-map/shapes";
import { creeksIn, unnamed, withCreeks, type Creek } from "./creeks";
import { pack } from "./pack";

const CELL: Cell = [265, 398];
/** From west to east through the middle of the square's first tile of zoom 12, which is 8192 steps wide. */
const CREEK: Creek = ["Bear Creek", 6, 0, 4096, 4000, 0, 4192, 0];
const line = (points: [number, number][], props: Props): Feature => ({ type: 2, props, shape: shapeOf([points]) });
const inFirst = (water: Feature[], creeks: Creek[] = [CREEK], z = 12) => withCreeks(water, creeks, CELL, z, CELL[0] * 2 ** (z - 10), CELL[1] * 2 ** (z - 10)).map((f) => [f.props.name ?? "", linesOf(f.shape)]);

describe("small creeks", () => {
  it("writes lines as it reads them", () => {
    const lines: [number, number][][] = [[[5, -64], [4160, 300], [2, 2]], [[0, 0], [-1, 1]]];
    expect(linesOf(shapeOf(lines))).toEqual(lines);
  });

  it("draws one where the map has no line", () => {
    expect(inFirst([])).toEqual([["Bear Creek", [[[0, 2048], [4096, 2048]]]]]);
    const road = line([[0, 0], [9, 9]], { kind: "drain" });
    expect(inFirst([road]).map(([name]) => name)).toEqual(["", "Bear Creek"]);
  });

  it("gives its name to a line that is there already, and not to a stream that runs into it", () => {
    const [first, second] = inFirst([line([[0, 2060], [2000, 2059], [4096, 2060]], { kind: "stream" }), line([[2000, 0], [2000, 1000], [2000, 2050]], { kind: "stream" })]);
    expect(first).toEqual(["Bear Creek", [[[0, 2060], [4096, 2060]]]]);
    expect(second).toEqual(["", [[[2000, 0], [2000, 2050]]]]);
  });

  it("comes with zoom 12, a long one with zoom 11", () => {
    const long: Creek = ["Long Creek", 25, ...CREEK.slice(2) as number[]];
    expect(inFirst([], [CREEK, long], 11).map(([name]) => name)).toEqual(["Long Creek"]);
    expect(inFirst([], [CREEK, long], 10)).toEqual([]);
  });

  it("leaves out one the map names, however it writes it, but not another of the same name far away", () => {
    const at = (name: string, y: number) => ({ id: tileId(14, CELL[0] * 16, CELL[1] * 16 + 2), data: new Uint8Array(gzipSync(writeTile([{ name: "water", extent: 4096, features: [line([[0, y], [4096, y]], { kind: "stream", name })] }]))) });
    const short: Creek = ["Bear Creek", 2, 0, 4200, 2000, 0];
    expect(unnamed([short], [at("Bear Cr.", 100)], CELL)).toEqual([]);
    expect(unnamed([short], [at("Mill Creek", 100)], CELL)).toEqual([short]);
    expect(unnamed([["Bear Creek", 2, 20000, 20000, 2000, 0]], [at("Bear Creek", 100)], CELL)).toHaveLength(1);
  });

  it("are in the streets' file, and nothing changes without them", async () => {
    const data = new Uint8Array(gzipSync(writeTile([{ name: "earth", extent: 4096, features: [{ type: 3, props: {}, shape: Uint8Array.of(9, 50, 34) }] }])));
    const tiles = [{ id: tileId(12, CELL[0] * 4, CELL[1] * 4), data }];
    const size = (creeks?: Creek[]) => pack({ kind: "streets", cell: CELL, tiles, creeks }).files[0]!.data.length;
    expect(size([CREEK])).toBeGreaterThan(size());
    expect(size([])).toBe(size());
    const kept = gzipSync(JSON.stringify({ "265-398": [CREEK] }));
    expect(await creeksIn({ get: async (p) => (p === "creeks-1/16-24.json.gz" ? new Uint8Array(kept) : null) }, CELL)).toEqual({ "265-398": [CREEK] });
    expect(await creeksIn({ get: async () => null }, CELL)).toEqual({});
    expect(readTile(writeTile([]))).toEqual([]);
  });
});
