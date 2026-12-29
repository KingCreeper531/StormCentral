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
  /** The numbers of the build's cells it is made of, going up. One close up; for the country, those that no alert tells apart are one. */
  ids: readonly number[];
  /** The lines around it and its holes, in no order: 2n is line n as it is, 2n + 1 from its end to its start. */
  edge: readonly number[];
}
export interface Shapes {
  scale: number;
  lines: readonly Line[];
  cells: readonly Cell[];
  /** By the zone's number in the build: places in `cells`. */
  zones: ReadonlyMap<number, readonly number[]>;
}

/** How the numbers are read and written: plainly here, or by `packer` (lib/zones/coder.ts), which goes by what kind each is. */
export interface Reading {
  /** From 0 on. */
  count(kind?: number): number;
  step(kind?: number): number;
}
export interface Writing {
  count(n: number, kind?: number): void;
  step(n: number, kind?: number): void;
}
/** Kinds of numbers, below 100; above it are the steps from corner to corner, by how long the one before was. */
const [SIZE, ID, RUN, LATE, SIDE, ZONE, CELLS, CELL] = [1, 2, 3, 4, 5, 6, 7, 8];
const size = (n: number) => Math.min(6, 32 - Math.clz32(Math.abs(n)));
const acrossKind = (before: number) => 100 + size(before);
const upKind = (across: number, before: number) => 110 + size(across) * 7 + size(before);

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

/** So many of the cells named last are known by their place among them. */
const LATELY = 60;

const many = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

export function readShapes({ count, step }: Reading): Shapes {
  const scale = count();
  // How many corners each line has, and whether it begins where the one before ended; then all steps across, then all up.
  const sizes = many(count(), () => count(SIZE));
  const steps = sizes.reduce((sum, n) => sum + (n >> 1) - (n & 1), 0);
  let last = 0;
  const across = many(steps, () => (last = step(acrossKind(last))));
  last = 0;
  const up = across.map((x) => (last = step(upKind(x, last))));
  let [x, y, i] = [0, 0, 0];
  const lines = sizes.map((n) => {
    const line: [number, number][] = n & 1 ? [[x, y]] : [];
    while (line.length < n >> 1) {
      x += across[i]!;
      y += up[i++]!;
      line.push([x, y]);
    }
    return line;
  });
  let [id, cell, zone] = [0, 0, 0];
  const cells = many(count(), () => {
    const ids: number[] = [];
    for (let runs = count(RUN); runs > 0; runs--) {
      id += step(ID);
      for (let n = count(RUN); n > 0; n--) ids.push(id++);
      id--;
    }
    return { ids, edge: [] as number[] };
  });
  // Which cell goes along each line forward, and which backward (0: none), by how lately each was named.
  const lately: number[] = [];
  for (let side = 0; side < lines.length * 2; side++) {
    const n = count(LATE + (side & 1) * 10);
    const c = n ? lately.splice(n - 1, 1)[0]! : (lately[0] ?? 0) + step(SIDE);
    lately.unshift(c);
    lately.length = Math.min(lately.length, LATELY);
    if (c) cells[c - 1]!.edge.push(side);
  }
  for (let more = count(); more > 0; more--) {
    const side = count();
    cells[count() - 1]!.edge.push(side);
  }
  const zones = new Map(many(count(), () => [(zone += count(ZONE)), many(count(CELLS), () => (cell += step(CELL)))] as const));
  return { scale, lines, cells, zones };
}

export function writeShapes({ count, step }: Writing, s: Shapes): void {
  count(s.scale);
  count(s.lines.length);
  let [x, y] = [0, 0];
  const [across, up]: [number[], number[]] = [[], []];
  for (const line of s.lines) {
    const on = line[0]![0] === x && line[0]![1] === y;
    count(line.length * 2 + (on ? 1 : 0), SIZE);
    for (const [a, b] of on ? line.slice(1) : line) {
      across.push(a - x);
      up.push(b - y);
      [x, y] = [a, b];
    }
  }
  across.forEach((n, i) => step(n, acrossKind(i ? across[i - 1]! : 0)));
  up.forEach((n, i) => step(n, upKind(across[i]!, i ? up[i - 1]! : 0)));
  let [id, cell, zone] = [0, 0, 0];
  count(s.cells.length);
  for (const c of s.cells) {
    const runs: [number, number][] = [];
    for (const n of c.ids) {
      const run = runs.at(-1);
      if (run && run[0] + run[1] === n) run[1]++;
      else runs.push([n, 1]);
    }
    count(runs.length, RUN);
    for (const [from, n] of runs) {
      step(from - id, ID);
      count(n, RUN);
      id = from + n - 1;
    }
  }
  const sides = new Array<number>(s.lines.length * 2).fill(0);
  // Rounded, a very thin cell can lie the wrong way around: then two go along a line in one direction.
  const more: number[] = [];
  s.cells.forEach((c, i) => c.edge.forEach((l) => (sides[l] ? more.push(l, i + 1) : (sides[l] = i + 1))));
  const lately: number[] = [];
  for (const [side, c] of sides.entries()) {
    const at = lately.indexOf(c);
    count(at + 1, LATE + (side & 1) * 10);
    if (at >= 0) lately.splice(at, 1);
    else step(c - (lately[0] ?? 0), SIDE);
    lately.unshift(c);
    lately.length = Math.min(lately.length, LATELY);
  }
  count(more.length / 2);
  for (const n of more) count(n);
  count(s.zones.size);
  for (const [z, cells] of s.zones) {
    count(z - zone, ZONE);
    zone = z;
    count(cells.length, CELLS);
    for (const c of cells) {
      step(c - cell, CELL);
      cell = c;
    }
  }
}

/**
 * Only these zones (numbers going up), with what they need. Cells that none of `apart` tells from each other become one
 * and lose the borders between them, and lines that no longer meet a third are joined: nobody sees those.
 */
export function shapesOf(s: Shapes, zones: readonly number[], apart: ReadonlySet<number> = new Set(zones)): Shapes {
  const wanted = new Set(zones);
  const [own, tells] = [new Map<number, number[]>(), new Map<number, string>()];
  for (const [z, cells] of s.zones) {
    if (!wanted.has(z) && !apart.has(z)) continue;
    for (const c of cells) {
      if (wanted.has(z)) own.set(c, [...(own.get(c) ?? []), z]);
      tells.set(c, `${tells.get(c) ?? ""},${z}`);
    }
  }
  const groups = new Map<string, number[]>();
  for (const c of [...own.keys()].sort((a, b) => a - b)) groups.set(tells.get(c)!, [...(groups.get(tells.get(c)!) ?? []), c]);
  const joined = [...groups.values()].map((cells) => ({ ids: cells.flatMap((c) => s.cells[c]!.ids).sort((a, b) => a - b), zones: own.get(cells[0]!)!, rings: ringsAround(s, cells) }));

  // Corners where more than one line goes on.
  const key = (l: number, end: 0 | 1) => {
    const line = s.lines[l]!;
    return line[end ? line.length - 1 : 0]!.join();
  };
  const at = new Map<string, Set<number>>();
  for (const l of new Set(joined.flatMap((c) => c.rings.flatMap((r) => r.map((x) => x >> 1))))) for (const end of [0, 1] as const) at.set(key(l, end), (at.get(key(l, end)) ?? new Set()).add(l));
  const meets = (l: number) => at.get(key(l >> 1, l & 1 ? 0 : 1))!.size !== 2;
  // Each ring in pieces from one such corner to the next: neighbors go along the same pieces.
  const lines: Line[] = [];
  const known = new Map<string, number>();
  const cells = joined.map((c) => ({
    ...c,
    rings: c.rings.map((ring) => {
      const cut = ring.findIndex(meets);
      const turned = [...ring.slice(cut + 1), ...ring.slice(0, cut + 1)];
      const pieces: number[][] = [[]];
      for (const l of turned) {
        pieces.at(-1)!.push(l);
        if (cut >= 0 && meets(l)) pieces.push([]);
      }
      return pieces.flatMap((piece) => {
        if (!piece.length) return [];
        // A whole ring without such a corner: beginning at its lowest line, whoever goes along it.
        const least = Math.min(...piece.map((l) => l >> 1));
        const from = cut < 0 ? piece.findIndex((l) => l >> 1 === least) : 0;
        const way = [...piece.slice(from), ...piece.slice(0, from)];
        const back = cut < 0 ? [way[0]!, ...way.slice(1).reverse()].map((l) => l ^ 1) : way.toReversed().map((l) => l ^ 1);
        const [there, other] = [way.join(), back.join()];
        const as = known.get(there);
        if (as !== undefined) return [as];
        const reverse = known.get(other);
        if (reverse !== undefined) return [reverse ^ 1];
        known.set(there, lines.length * 2);
        lines.push(way.flatMap((l, i) => pointsOf(s, l).slice(i ? 1 : 0)));
        return [lines.length * 2 - 2];
      });
    }),
  }));
  const { order, place } = walked(lines);
  const found = new Map<number, number[]>(zones.map((z) => [z, []]));
  cells.forEach((c, i) => c.zones.forEach((z) => found.get(z)!.push(i)));
  return {
    scale: s.scale,
    lines: order.map((l) => (l & 1 ? lines[l >> 1]!.toReversed() : lines[l >> 1]!)),
    cells: cells.map(({ ids, rings }) => ({ ids, edge: rings.flat().map((l) => place.get(l >> 1)! ^ (l & 1)) })),
    zones: found,
  };
}

/** Lines in an order in which most begin where the one before ended (`order`: 2n + 1 is line n backward), and where each came to be. */
function walked(lines: readonly Line[]): { order: number[]; place: Map<number, number> } {
  const at = new Map<string, number[]>();
  lines.forEach((l, i) => new Set([l[0]!.join(), l.at(-1)!.join()]).forEach((p) => at.set(p, [...(at.get(p) ?? []), i])));
  const place = new Map<number, number>();
  const order: number[] = [];
  const byStart = lines.map((_, i) => i).sort((a, b) => lines[a]![0]![0] - lines[b]![0]![0] || lines[a]![0]![1] - lines[b]![0]![1]);
  for (const start of byStart)
    while (!place.has(start)) {
      for (let here = lines[start]![0]!.join(); ; ) {
        const near = at.get(here)!.filter((l) => !place.has(l));
        if (!near.length) break;
        const l = near.reduce((a, b) => (lines[b]!.length > lines[a]!.length ? b : a));
        const back = lines[l]![0]!.join() !== here ? 1 : 0;
        place.set(l, order.length * 2 + back);
        order.push(l * 2 + back);
        here = (back ? lines[l]![0]! : lines[l]!.at(-1)!).join();
      }
    }
  return { order, place };
}

type Position = [number, number];
type Ring = Position[];

/** The lines around some cells, each in the direction their cell goes along it: what two of them share is inside and falls out. */
export function around(s: Shapes, cells: Iterable<number>): number[] {
  // Counted, not only noted: rounded, a very thin cell can lie the wrong way around, and its line is there twice.
  const net = new Map<number, number>();
  for (const c of cells) for (const l of s.cells[c]!.edge) net.set(l >> 1, (net.get(l >> 1) ?? 0) + (l & 1 ? -1 : 1));
  return [...net].flatMap(([l, n]) => Array.from({ length: Math.abs(n) }, () => l * 2 + (n < 0 ? 1 : 0)));
}

const pointsOf = (s: Shapes, l: number) => (l & 1 ? s.lines[l >> 1]!.toReversed() : s.lines[l >> 1]!);
const areaOf = (r: Line) => {
  let sum = 0;
  for (let i = 1; i < r.length; i++) sum += (r[i - 1]![0] - r[0]![0]) * (r[i]![1] - r[0]![1]) - (r[i]![0] - r[0]![0]) * (r[i - 1]![1] - r[0]![1]);
  return sum / 2;
};
const boxOf = (r: Line) => {
  let [w, e, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of r) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < b) b = y;
    if (y > t) t = y;
  }
  return [w, e, b, t] as const;
};
const holds = (r: Line, [x, y]: readonly [number, number]) => {
  let inside = false;
  for (let i = 1; i < r.length; i++) {
    const [[ax, ay], [bx, by]] = [r[i - 1]!, r[i]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

/** The rings around some cells together, as numbers of lines. */
function ringsAround(s: Shapes, cells: Iterable<number>): number[][] {
  const from = new Map<string, number[]>();
  const rings: number[][] = [];
  const end = (l: number, last: boolean) => {
    const line = s.lines[l >> 1]!;
    return line[(l & 1) === (last ? 1 : 0) ? 0 : line.length - 1]!.join();
  };
  for (const l of around(s, cells)) {
    const a = end(l, false);
    if (a === end(l, true)) rings.push([l]);
    else from.set(a, [...(from.get(a) ?? []), l]);
  }
  // From line to line until it's back at a corner it has been at: there a ring is done, so none crosses itself in a point.
  for (const [start, first] of from)
    while (first.length) {
      let way: { at: string; line: number }[] = [];
      let at = start;
      do {
        const line = from.get(at)?.pop();
        if (line === undefined) throw new Error("A zone's outline doesn't close");
        way.push({ at, line });
        at = end(line, true);
        const back = way.findIndex((w) => w.at === at);
        if (back < 0) continue;
        rings.push(way.slice(back).map((w) => w.line));
        way = way.slice(0, back);
      } while (way.length);
    }
  return rings;
}

/** The outline of some cells together, as GeoJSON; null when nothing of them is wide enough to have one. */
export function outlineOf(s: Shapes, cells: Iterable<number>): PolygonalGeometry | null {
  const rings = ringsAround(s, cells).map((lines) => ({ lines, ring: lines.flatMap((l, i) => pointsOf(s, l).slice(i ? 1 : 0)) as Line }));
  const sized = rings.map((r) => ({ ...r, area: areaOf(r.ring) })).filter((r) => r.area !== 0);
  if (!sized.length) return null;
  // Cells go one way around and their holes the other. The larger ones are outside.
  const way = Math.sign(sized.reduce((most, r) => (Math.abs(r.area) > Math.abs(most.area) ? r : most)).area);
  const outer = sized.filter((r) => Math.sign(r.area) === way).sort((a, b) => Math.abs(a.area) - Math.abs(b.area));
  const polygons = outer.map((r) => [r.lines]);
  const boxes: ReturnType<typeof boxOf>[] = [];
  for (const hole of sized.filter((r) => Math.sign(r.area) !== way)) {
    const middle = hole.ring[0]!;
    const next = hole.ring[1]!;
    const on = [(middle[0] + next[0]) / 2, (middle[1] + next[1]) / 2] as const;
    const i = outer.findIndex((r, n) => {
      const [w, e, b, t] = (boxes[n] ??= boxOf(r.ring));
      return on[0] >= w && on[0] <= e && on[1] >= b && on[1] <= t && Math.abs(r.area) > Math.abs(hole.area) && (holds(r.ring, on) || holds(r.ring, middle));
    });
    if (i >= 0) polygons[i]!.push(hole.lines);
  }
  const degrees = (lines: number[]): Ring => lines.flatMap((l, i) => (l & 1 ? degreesOf(s, l >> 1).toReversed() : degreesOf(s, l >> 1)).slice(i ? 1 : 0) as Ring);
  const coordinates = polygons.map((p) => p.map(degrees));
  return coordinates.length === 1 ? { type: "Polygon", coordinates: coordinates[0]! } : { type: "MultiPolygon", coordinates };
}

const inDegrees = new WeakMap<Line, Position[]>();
/**
 * Lines as GeoJSON coordinates: the same points for everybody, which nobody may change. A border is in the outlines of
 * both its zones, of every alert for them, in their washes and their edges: with points of its own in each, the country's
 * warnings held every one of them seven times over.
 */
export function degreesOf(s: Shapes, line: number): Position[] {
  const l = s.lines[line]!;
  let got = inDegrees.get(l);
  if (!got) inDegrees.set(l, (got = l.map(([x, y]) => [x / s.scale, y / s.scale])));
  return got;
}
