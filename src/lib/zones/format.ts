/**
 * The shapes of the National Weather Service's zones, as scripts/zones/build.py writes them: lines, cells made of lines,
 * and zones made of cells. A cell is a piece of land or water that has the same zones everywhere, and a line between two
 * cells is there once, so neighbors can't leave a gap or lie over each other, however far they're simplified. A zone's
 * outline is made of the lines that only one of its cells has.
 */
import type { PolygonalGeometry } from "../geo";

/** Corners in whole steps of 1 / scale of a degree. */
export type Line = readonly (readonly [x: number, y: number])[];
export interface Cell {
  /** The same at every level of one build. */
  id: number;
  /** Its rings, as numbers of lines: 2n is line n as it is, 2n + 1 from its end to its start. */
  rings: readonly (readonly number[])[];
}
export interface Shapes {
  scale: number;
  lines: readonly Line[];
  cells: readonly Cell[];
  /** By the zone's number in the build: places in `cells`. */
  zones: ReadonlyMap<number, readonly number[]>;
}

/** Whole numbers, seven bits to a byte. */
export function reader(bytes: Uint8Array, at = 0) {
  const count = () => {
    let n = 0;
    for (let unit = 1; ; unit *= 128) {
      if (at >= bytes.length) throw new Error("The shapes end too early");
      const b = bytes[at++]!;
      n += (b & 127) * unit;
      if (b < 128) return n;
    }
  };
  const step = () => {
    const n = count();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  return { count, step, at: () => at };
}
export function writer() {
  const bytes: number[] = [];
  const count = (n: number) => {
    for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128);
    bytes.push(n);
  };
  return { bytes, count, step: (n: number) => count(n < 0 ? -2 * n - 1 : 2 * n) };
}

const many = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

export function readShapes({ count, step }: Pick<ReturnType<typeof reader>, "count" | "step">): Shapes {
  const scale = count();
  let [x, y] = [0, 0];
  const lines = many(count(), () => many(count(), () => [(x += step()), (y += step())] as const));
  let id = 0;
  const cells = many(count(), () => {
    id += count();
    let last = 0;
    return { id, rings: many(count(), () => many(count(), () => (last += step()))) };
  });
  let zone = 0;
  const zones = new Map(
    many(count(), () => {
      zone += count();
      let last = 0;
      return [zone, many(count(), () => (last += step()))] as const;
    }),
  );
  return { scale, lines, cells, zones };
}

export function writeShapes({ count, step }: Pick<ReturnType<typeof writer>, "count" | "step">, s: Shapes): void {
  count(s.scale);
  count(s.lines.length);
  let [x, y] = [0, 0];
  for (const line of s.lines) {
    count(line.length);
    for (const [a, b] of line) {
      step(a - x);
      step(b - y);
      [x, y] = [a, b];
    }
  }
  count(s.cells.length);
  let id = 0;
  for (const cell of s.cells) {
    count(cell.id - id);
    id = cell.id;
    count(cell.rings.length);
    let last = 0;
    for (const ring of cell.rings) {
      count(ring.length);
      for (const l of ring) {
        step(l - last);
        last = l;
      }
    }
  }
  count(s.zones.size);
  let zone = 0;
  for (const [z, cells] of s.zones) {
    count(z - zone);
    zone = z;
    count(cells.length);
    let last = 0;
    for (const c of cells) {
      step(c - last);
      last = c;
    }
  }
}

/** Only these zones (numbers going up), with the cells and lines they need. */
export function shapesOf(s: Shapes, zones: readonly number[]): Shapes {
  const cells = [...new Set(zones.flatMap((z) => s.zones.get(z)!))].sort((a, b) => a - b);
  const lines = [...new Set(cells.flatMap((c) => s.cells[c]!.rings.flatMap((r) => r.map((l) => l >> 1))))].sort((a, b) => a - b);
  const [cellAt, lineAt] = [new Map(cells.map((c, i) => [c, i])), new Map(lines.map((l, i) => [l, i]))];
  return {
    scale: s.scale,
    lines: lines.map((l) => s.lines[l]!),
    cells: cells.map((c) => ({ id: s.cells[c]!.id, rings: s.cells[c]!.rings.map((r) => r.map((l) => lineAt.get(l >> 1)! * 2 + (l & 1))) })),
    zones: new Map(zones.map((z) => [z, s.zones.get(z)!.map((c) => cellAt.get(c)!)])),
  };
}

type Position = [number, number];
type Ring = Position[];

/** The lines around some cells, each in the direction their cell goes along it: what two of them share is inside and falls out. */
export function around(s: Shapes, cells: Iterable<number>): number[] {
  // Counted, not only noted: rounded, a very thin cell can lie the wrong way around, and its line is there twice.
  const net = new Map<number, number>();
  for (const c of cells) for (const ring of s.cells[c]!.rings) for (const l of ring) net.set(l >> 1, (net.get(l >> 1) ?? 0) + (l & 1 ? -1 : 1));
  return [...net].flatMap(([l, n]) => Array.from({ length: Math.abs(n) }, () => l * 2 + (n < 0 ? 1 : 0)));
}

const pointsOf = (s: Shapes, l: number) => (l & 1 ? s.lines[l >> 1]!.toReversed() : s.lines[l >> 1]!);
const areaOf = (r: Line) => {
  let sum = 0;
  for (let i = 1; i < r.length; i++) sum += (r[i - 1]![0] - r[0]![0]) * (r[i]![1] - r[0]![1]) - (r[i]![0] - r[0]![0]) * (r[i - 1]![1] - r[0]![1]);
  return sum / 2;
};
const holds = (r: Line, [x, y]: readonly [number, number]) => {
  let inside = false;
  for (let i = 1; i < r.length; i++) {
    const [[ax, ay], [bx, by]] = [r[i - 1]!, r[i]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

/** The outline of some cells together, as GeoJSON; null when nothing of them is wide enough to have one. */
export function outlineOf(s: Shapes, cells: Iterable<number>): PolygonalGeometry | null {
  const from = new Map<string, Line[]>();
  const rings: Line[] = [];
  const key = (p: readonly [number, number]) => `${p[0]},${p[1]}`;
  for (const l of around(s, cells)) {
    const line = pointsOf(s, l);
    const [a, b] = [key(line[0]!), key(line.at(-1)!)];
    if (a === b) rings.push(line);
    else from.set(a, [...(from.get(a) ?? []), line]);
  }
  // From line to line until it's back at a corner it has been at: there a ring is done, so none crosses itself in a point.
  for (const [start, first] of from) {
    while (first.length) {
      let way: { at: string; line: Line }[] = [];
      let at = start;
      do {
        const line = from.get(at)?.pop();
        if (!line) throw new Error("A zone's outline doesn't close");
        way.push({ at, line });
        at = key(line.at(-1)!);
        const back = way.findIndex((w) => w.at === at);
        if (back < 0) continue;
        rings.push([way[back]!.line[0]!, ...way.slice(back).flatMap((w) => w.line.slice(1))]);
        way = way.slice(0, back);
      } while (way.length);
    }
  }
  const sized = rings.map((ring) => ({ ring, area: areaOf(ring) })).filter((r) => r.area !== 0);
  if (!sized.length) return null;
  // Cells go one way around and their holes the other. The larger ones are outside.
  const way = Math.sign(sized.reduce((most, r) => (Math.abs(r.area) > Math.abs(most.area) ? r : most)).area);
  const outer = sized.filter((r) => Math.sign(r.area) === way).sort((a, b) => Math.abs(a.area) - Math.abs(b.area));
  const polygons = outer.map((r) => [r.ring]);
  for (const hole of sized.filter((r) => Math.sign(r.area) !== way)) {
    const middle = hole.ring[0]!;
    const next = hole.ring[1]!;
    const on = [(middle[0] + next[0]) / 2, (middle[1] + next[1]) / 2] as const;
    const i = outer.findIndex((r) => Math.abs(r.area) > Math.abs(hole.area) && (holds(r.ring, on) || holds(r.ring, middle)));
    if (i >= 0) polygons[i]!.push(hole.ring);
  }
  const degrees = (r: Line): Ring => r.map(([x, y]) => [x / s.scale, y / s.scale]);
  const coordinates = polygons.map((p) => p.map(degrees));
  return coordinates.length === 1 ? { type: "Polygon", coordinates: coordinates[0]! } : { type: "MultiPolygon", coordinates };
}

/** Lines as GeoJSON coordinates. */
export const degreesOf = (s: Shapes, line: number): Position[] => s.lines[line]!.map(([x, y]) => [x / s.scale, y / s.scale]);
