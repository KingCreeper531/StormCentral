/**
 * Where the plates of US highways stand at zoom 8 and 9. The world's map has the numbers of trunk roads there, but its
 * primary roads are one shape without any: US 281 in Kansas had no number until zoom 10. So the build looks the numbers up
 * in the tiles of zoom 10 and writes points for them, a few bytes each.
 */
import { CELL_ZOOM } from "../../src/lib/own-map/cells";
import { pointAt, readTile, type Feature } from "../../src/lib/own-map/mvt";
import { linesOf, type Point } from "../../src/lib/own-map/shapes";
import { numberOf } from "../../src/lib/own-map/trim";

/** The zooms that get them. */
export const PLATE_ZOOMS: readonly number[] = [CELL_ZOOM - 2, CELL_ZOOM - 1];
const EXTENT = 4096;
/**
 * So far apart stand two of one road, of the tile's side: 150 pixels at zoom 8 and 110 at 9, where a road crosses
 * fewer tiles of the view. A plate gives way to a town's name, and then the next one should still be in view.
 */
const apart = (z: number) => EXTENT * (z < CELL_ZOOM - 1 ? 0.3 : 0.22);
/** Where on a piece of road one may stand, the best place first. */
const PLACES = [0.5, 0.02, 0.98];

const lengthOf = (line: readonly Point[]) => line.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0);

/** The point so far along a line. */
function along(line: readonly Point[], way: number): Point {
  let left = way;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
    const d = Math.hypot(bx - ax, by - ay);
    if (d && d >= left) return [ax + ((bx - ax) * left) / d, ay + ((by - ay) * left) / d];
    left -= d;
  }
  return line[0]!;
}

/** The plates in a tile of zoom `z`, from the unpacked tiles of zoom 10 in it, each with its place there. */
export function platesIn(z: number, below: readonly { dx: number; dy: number; tile: Uint8Array }[]): Feature[] {
  const side = 2 ** (CELL_ZOOM - z);
  const found: { number: string; at: Point; length: number; rank: number }[] = [];
  for (const { dx, dy, tile } of below)
    for (const l of readTile(tile, (n) => n === "roads")) {
      const k = EXTENT / l.extent / side;
      for (const f of l.features) {
        // The others have theirs already, and a road that isn't drawn yet needs none.
        if (f.type !== 2 || f.props.kind_detail !== "primary" || f.props.kind === "highway" || f.props.is_link || Number(f.props.min_zoom ?? 0) > z) continue;
        const number = numberOf(f.props);
        if (number?.network !== "US:US") continue;
        for (const line of linesOf(f.shape)) {
          const length = lengthOf(line);
          PLACES.forEach((part, rank) => {
            const [x, y] = along(line, length * part);
            // Tiles also have their neighbours' roads along the edge.
            if (x < 0 || y < 0 || x >= l.extent || y >= l.extent) return;
            found.push({ number: number.shield_text, at: [Math.round(x * k + (dx * EXTENT) / side), Math.round(y * k + (dy * EXTENT) / side)], length, rank });
          });
        }
      }
    }
  // The middles first, and of those the longest pieces': a short one is a crossing or a bridge.
  found.sort((a, b) => a.rank - b.rank || b.length - a.length);
  const out: typeof found = [];
  for (const p of found) if (!out.some((o) => o.number === p.number && Math.hypot(o.at[0] - p.at[0], o.at[1] - p.at[1]) < apart(z))) out.push(p);
  return out.map(({ number, at }) => ({ type: 1, props: { shield_text: number, network: "US:US" }, shape: pointAt(at[0], at[1]) }));
}

