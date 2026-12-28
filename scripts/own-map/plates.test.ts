import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pointOf, readTile, writeTile, type Props } from "../../src/lib/own-map/mvt";
import { tileId } from "../../src/lib/own-map/pmtiles";
import { shapeOf, type Point } from "../../src/lib/own-map/shapes";
import { pack } from "./pack";
import { platesIn } from "./plates";

const road = (line: Point[], props: Props = {}) => ({ type: 2 as const, shape: shapeOf([line]), props: { kind: "major_road", kind_detail: "primary", min_zoom: 7, network: "US:US", shield_text: "281", ref: "US 281", ...props } });
const tile = (...roads: ReturnType<typeof road>[]) => writeTile([{ name: "roads", extent: 4096, features: roads }]);
const across: Point[] = [[0, 1000], [4096, 1000]];
const plates = (z: number, below: Parameters<typeof platesIn>[1]) => platesIn(z, below).map((f) => [f.props.shield_text, ...pointOf(f.shape)!]);

describe("the plates of US highways far out", () => {
  it("stand in the middle of the road, where its tile lies in the one farther out", () => {
    expect(plates(9, [{ dx: 1, dy: 0, tile: tile(road(across)) }])).toContainEqual(["281", 3072, 500]);
    expect(plates(8, [{ dx: 3, dy: 2, tile: tile(road(across)) }])).toContainEqual(["281", 3584, 2298]);
  });

  it("are only for main roads that have none of their own there and are drawn", () => {
    const none: Props[] = [{ kind_detail: "trunk" }, { kind: "highway" }, { is_link: true }, { min_zoom: 9 }, { network: "US:KS", shield_text: "4", ref: "KS 4" }, { network: "US:US:Business", ref: "US 281 Business" }];
    for (const props of none) expect(plates(8, [{ dx: 0, dy: 0, tile: tile(road(across, props)) }]), JSON.stringify(props)).toEqual([]);
  });

  it("keep their distance along one road, and each road has its own", () => {
    const row = [0, 1, 2, 3].map((dx) => ({ dx, dy: 0, tile: tile(road(across), road([[0, 3000], [2000, 3000]], { shield_text: "36", ref: "US 36" })) }));
    const got = plates(8, row);
    for (const road of ["281", "36"]) {
      const at = got.filter(([n]) => n === road).map(([, x]) => x as number).sort((a, b) => a - b);
      expect(at.length, road).toBeGreaterThan(1);
      for (const [i, x] of at.slice(1).entries()) expect(x - at[i]!, road).toBeGreaterThan(1200);
    }
  });

  it("aren't put on a neighbour's road over the edge", () => {
    expect(plates(9, [{ dx: 0, dy: 0, tile: tile(road([[4100, 0], [4100, 4096]])) }])).toEqual([]);
  });

  it("go into the tile they belong to", () => {
    const empty = gzipSync(tile(road(across, { kind: "highway", kind_detail: "motorway" })));
    const { files } = pack({ kind: "tiles", tiles: [57, 58].map((x) => ({ id: tileId(8, x, 98), data: empty })), numbered: [{ id: tileId(10, 58 * 4 + 1, 98 * 4), data: gzipSync(tile(road(across))) }] });
    const got = files.map((f) => readTile(gunzipSync(f.data)).find((l) => l.name === "plates")?.features.length ?? 0);
    expect(got).toEqual([0, 1]);
  });
});
