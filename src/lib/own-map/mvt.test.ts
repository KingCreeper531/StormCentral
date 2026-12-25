import { describe, expect, it } from "vitest";
import { closer, pointAt, pointOf, readTile, writeTile, type Kind } from "./mvt";

const tile = (type: Kind, ...shapes: Uint8Array[]) => writeTile([{ name: "x", extent: 4096, features: shapes.map((shape, n) => ({ type, props: { n }, shape })) }]);
const z = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);
/** The corners of a shape. */
function corners(shape: Uint8Array): [number, number][] {
  const v: number[] = [];
  let [n, k] = [0, 1];
  for (const b of shape) {
    n += (b & 127) * k;
    if (b > 127) k *= 128;
    else { v.push(n); [n, k] = [0, 1]; }
  }
  const out: [number, number][] = [];
  let [i, x, y] = [0, 0, 0];
  const of = (q: number) => (q % 2 ? -(q + 1) / 2 : q / 2);
  while (i < v.length) {
    const c = v[i++]!;
    if ((c & 7) !== 7) for (let m = c >> 3; m > 0; m--) out.push([(x += of(v[i++]!)), (y += of(v[i++]!))]);
  }
  return out;
}

describe("a quarter of a tile, drawn larger", () => {
  it("puts points where they are in that quarter, and leaves out the other quarters'", () => {
    const all = tile(1, pointAt(100, 200), pointAt(3000, 200), pointAt(3000, 4000));
    const of = (dx: 0 | 1, dy: 0 | 1) => readTile(closer(all, dx, dy)).flatMap((l) => l.features.map((f) => [f.props.n, ...pointOf(f.shape)!]));
    expect(of(0, 0)).toEqual([[0, 200, 400]]);
    expect(of(1, 0)).toEqual([[1, 1904, 400]]);
    expect(of(1, 1)).toEqual([[2, 1904, 3904]]);
    expect(of(0, 1)).toEqual([]);
  });

  it("keeps lines, closed areas and their holes in shape", () => {
    // Two rings: a square and a hole in it.
    const ring = Uint8Array.of(9, z(20), z(20), 26, z(40), z(0), z(0), z(40), z(-40), z(0), 15, 9, z(10), z(-30), 18, z(5), z(0), z(0), z(5), 15);
    const [f] = readTile(closer(tile(3, ring), 0, 0))[0]!.features;
    expect(corners(f!.shape)).toEqual(corners(ring).map(([x, y]) => [x * 2, y * 2]));
    expect(f!.shape.filter((b) => b === 15)).toHaveLength(2);
    expect(closer(tile(3, ring), 1, 1)).toHaveLength(0);
  });
});
