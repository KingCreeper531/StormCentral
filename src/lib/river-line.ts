/**
 * The river a flood warning is about, on the map's own water lines: whether a line there has its name, and the stretch
 * of it inside the warned area. Counted on December 25, 2026: of 132 warnings that name
 * one river the map had a line by that name in 127; the others spell it another way, or the map lacks it. Of 33 areas
 * with another named river in them the gauge was nearest to the lit one in all, by the gauge's own position.
 */
import type { Position } from "geojson";
import { geometryContains, type PolygonalGeometry } from "./geo";

const SHORT: Readonly<Record<string, string>> = { st: "saint", ste: "sainte", mt: "mount", ft: "fort", n: "north", s: "south", e: "east", w: "west", crk: "creek", riv: "river" };
/** "St. Mary's River" and "Saint Marys River" are one. */
const plain = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f.'’]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && w !== "the" && w !== "of")
    .map((w) => SHORT[w] ?? w)
    .join(" ");

/** Only the whole name counts: "Red River" isn't "Little Red River". */
export function sameRiver(river: string): (names: readonly unknown[]) => boolean {
  const wanted = plain(river);
  return (names) => names.some((n) => typeof n === "string" && plain(n) === wanted);
}

type Box = readonly [west: number, south: number, east: number, north: number];
const around = (points: readonly Position[]) => points.reduce<Box>(([w, s, e, n], [x, y]) => [Math.min(w, x!), Math.min(s, y!), Math.max(e, x!), Math.max(n, y!)], [Infinity, Infinity, -Infinity, -Infinity]);
/** A box's diagonal on the ground. */
const span = ([w, s, e, n]: Box) => Math.hypot((e - w) * Math.cos((((s + n) / 2) * Math.PI) / 180), n - s);
/** Of 376 areas with their river lit the line spans less than this of the area in three, and in all three it was the wrong water. */
const LEAST_SPAN = 0.25;
/**
 * Whether what bears the name is only a stub in the area: "Deep Fork River near Beggs" is "Deep Fork" on the map, and
 * the full name is on an old side channel 15 km away. `seen`: the part of the world on the screen; `whole` says that all
 * of the area is in it, and only then the answer holds. Until then the line is held against the part one sees, but
 * against the whole area when it doesn't reach the screen's edge: then all of it is known, however close one is.
 */
export function isStub(lines: readonly (readonly Position[])[], area: PolygonalGeometry, seen: Box = [-180, -90, 180, 90]): { stub: boolean; whole: boolean } {
  const all = around(area.type === "Polygon" ? area.coordinates.flat() : area.coordinates.flat(2));
  const part: Box = [Math.max(all[0], seen[0]), Math.max(all[1], seen[1]), Math.min(all[2], seen[2]), Math.min(all[3], seen[3])];
  const line = around(lines.flat());
  const ends = line[0] > seen[0] && line[1] > seen[1] && line[2] < seen[2] && line[3] < seen[3];
  return { stub: lines.length > 0 && span(line) < LEAST_SPAN * span(ends ? all : part), whole: part.every((x, i) => x === all[i]) };
}

/** How far along a–b, 0 to 1, it crosses c–d; null where it doesn't. */
function crossing(a: Position, b: Position, c: Position, d: Position): number | null {
  const [rx, ry, sx, sy] = [b[0]! - a[0]!, b[1]! - a[1]!, d[0]! - c[0]!, d[1]! - c[1]!];
  const by = rx * sy - ry * sx;
  if (!by) return null;
  const [qx, qy] = [c[0]! - a[0]!, c[1]! - a[1]!];
  const [t, u] = [(qx * sy - qy * sx) / by, (qx * ry - qy * rx) / by];
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null;
}

/** The stretches of a line inside an area, cut where its edge is. */
export function inside(line: readonly Position[], area: PolygonalGeometry): Position[][] {
  const edges = (area.type === "Polygon" ? [area.coordinates] : area.coordinates).flat();
  const out: Position[][] = [];
  let piece: Position[] = [];
  const end = () => {
    if (piece.length > 1) out.push(piece);
    piece = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const at = (t: number): Position => (t === 0 ? a : t === 1 ? b : [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t]);
    const cuts = [0, 1];
    for (const ring of edges)
      for (let k = 1; k < ring.length; k++) {
        const t = crossing(a, b, ring[k - 1]!, ring[k]!);
        if (t != null) cuts.push(t);
      }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      const [from, to] = [cuts[k - 1]!, cuts[k]!];
      if (from === to) continue;
      const middle = at((from + to) / 2);
      if (!geometryContains(area, { lon: middle[0]!, lat: middle[1]! })) end();
      else piece.push(...(piece.length ? [] : [at(from)]), at(to));
    }
  }
  end();
  return out;
}
