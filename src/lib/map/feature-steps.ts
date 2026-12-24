/**
 * Hands a long list of shapes to the map piece by piece. MapLibre copies what it's given value by value on the page's
 * own thread: every hazard of the country (150,000 points) holds it up for a quarter of a second on a good computer,
 * and they were handed over whole at each change, several times while the page opens. So what lies in view goes first
 * and all at once, then the rest in small helpings, the most dangerous first; after that only what is new, changed or
 * over. The features' order on the map has to come from a sort key then: later ones are added behind the others.
 */
import type { Feature, Geometry } from "geojson";

/** [west, south, east, north] */
export type Box = readonly [number, number, number, number];

export interface Step {
  /** Ids of those that are over. */
  remove: string[];
  /** New ones, and changed ones (they take their own place). */
  add: Feature[];
  /** There's more to hand over. */
  more: boolean;
}

const measured = new WeakMap<Geometry, { box: Box; points: number }>();
function measure(g: Geometry) {
  const kept = measured.get(g);
  if (kept) return kept;
  let [w, s, e, n, points] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  const walk = (c: readonly unknown[]) => {
    if (typeof c[0] !== "number") return (c as (readonly unknown[])[]).forEach(walk);
    const [x, y] = c as [number, number];
    points++;
    w = Math.min(w, x);
    s = Math.min(s, y);
    e = Math.max(e, x);
    n = Math.max(n, y);
  };
  if (g.type !== "GeometryCollection") walk(g.coordinates);
  const got = { box: [w, s, e, n] as const, points };
  measured.set(g, got);
  return got;
}

const touch = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

const same = (a: Feature, b: Feature) => {
  if (a === b) return true;
  if (a.geometry !== b.geometry) return false;
  const [p, q] = [a.properties ?? {}, b.properties ?? {}];
  const keys = Object.keys(p);
  return keys.length === Object.keys(q).length && keys.every((k) => p[k] === q[k]);
};

/**
 * The next helping on the way from what the map has (`has`, by id) to what it should show (`want`, the most important
 * last; each with its id in the property `key`), and puts it into `has`. `points`: how much one helping may weigh.
 */
export function nextStep(has: Map<string, Feature>, want: readonly Feature[], key: string, o: { inView: Box; points: number }): Step {
  const wanted = new Map<string, Feature>();
  // Of two with one id the more important one stays: the map takes only one.
  for (const f of want) wanted.set(String(f.properties?.[key]), f);
  const remove = [...has.keys()].filter((id) => !wanted.has(id));
  const open = [...wanted].filter(([id, f]) => {
    const old = has.get(id);
    return !old || !same(old, f);
  });
  const now = new Set(open.filter(([, f]) => touch(measure(f.geometry).box, o.inView)).map(([id]) => id));
  let left = o.points - open.reduce((sum, [id, f]) => sum + (now.has(id) ? measure(f.geometry).points : 0), 0);
  for (let i = open.length - 1; i >= 0 && left > 0; i--) {
    const [id, f] = open[i]!;
    if (now.has(id)) continue;
    now.add(id);
    left -= measure(f.geometry).points;
  }
  const add = open.filter(([id]) => now.has(id));
  for (const id of remove) has.delete(id);
  for (const [id, f] of add) has.set(id, f);
  return { remove, add: add.map(([, f]) => f), more: add.length < open.length };
}
