/**
 * Where a story is about: the states it names, and the ones that make up the regions it names ("the Ohio Valley").
 * For picking a map that shows that place, and for the size of a radar map.
 */
import { readFileSync } from "node:fs";
import type { MultiPolygon, Polygon, Position } from "geojson";
import { STATE_NAMES } from "../shorts/narration";

const REGIONS: [RegExp, string][] = [
  [/\bsouth(ern)? plains\b/i, "TX OK"],
  [/\bcentral plains\b/i, "KS NE"],
  [/\bnorthern plains\b/i, "ND SD"],
  [/\b(southern and central|central and southern) plains\b/i, "TX OK KS NE"],
  [/\b(central and northern|northern and central) plains\b/i, "KS NE SD ND"],
  [/\bupper midwest\b/i, "MN WI MI IA"],
  [/\b(?<!upper )midwest\b/i, "IA MO IL IN OH MN WI MI"],
  [/\bgreat lakes\b/i, "MI WI IL IN OH NY"],
  [/\bmississippi valley\b/i, "MO AR TN MS LA IL"],
  [/\btennessee valley\b/i, "TN AL MS"],
  [/\bohio valley\b/i, "OH IN KY WV"],
  [/\bgulf coast\b/i, "TX LA MS AL FL"],
  [/\bsoutheast\b/i, "GA AL SC NC FL TN MS"],
  [/\bcarolinas\b/i, "NC SC"],
  [/\bmid-atlantic\b/i, "VA MD DE PA NJ"],
  [/\bnortheast\b/i, "NY PA NJ CT RI MA VT NH ME"],
  [/\bnew england\b/i, "CT RI MA VT NH ME"],
  [/\b(pacific )?northwest\b/i, "WA OR ID"],
  [/\bnorthern rockies\b/i, "MT ID WY"],
  [/\b(central rockies|southern rockies)\b/i, "CO NM UT"],
  [/\b(mountain|intermountain) west\b/i, "ID UT NV MT WY CO"],
  [/\bsouthwest\b/i, "AZ NM NV"],
];
const NAMES = Object.entries(STATE_NAMES)
  .filter(([, name]) => name !== "D.C.")
  // "West Virginia" before "Virginia": what a longer name took isn't read again.
  .sort((a, b) => b[1].length - a[1].length);

/** The states (postal codes) a text is about. Empty when it's the whole country, or a place this doesn't know. */
export function statesIn(text: string): string[] {
  const states = new Set<string>();
  let left = text;
  for (const [code, name] of NAMES) {
    const re = new RegExp(`\\b${name}\\b(?! Valley)`, "g");
    if (re.test(left)) states.add(code);
    left = left.replace(re, " ");
  }
  for (const [re, codes] of REGIONS) if (re.test(text)) for (const c of codes.split(" ")) states.add(c);
  return [...states];
}

export type Box = [west: number, south: number, east: number, north: number];

/** The file of state outlines: borders ("arcs") that neighbors share, each point as steps from the one before. */
interface Outlines {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: { states: { geometries: { type: "Polygon" | "MultiPolygon"; arcs: number[][] | number[][][]; properties: { name: string } }[] } };
}

let shapes: Map<string, MultiPolygon> | null = null;
/** The states' outlines (US Census Bureau), by postal code. */
export function stateShapes(): Map<string, MultiPolygon> {
  if (shapes) return shapes;
  const { transform, arcs, objects } = JSON.parse(readFileSync("shorts/vendor/states-10m.json", "utf8")) as Outlines;
  const lines = arcs.map((arc) => {
    let [x, y] = [0, 0];
    return arc.map(([dx, dy]): Position => {
      x += dx;
      y += dy;
      return [x * transform.scale[0] + transform.translate[0], y * transform.scale[1] + transform.translate[1]];
    });
  });
  // A negative number is the same border walked the other way.
  const ring = (ids: number[]) => ids.flatMap((i, n) => (i < 0 ? [...lines[~i]!].reverse() : lines[i]!).slice(n ? 1 : 0));
  const code = new Map(Object.entries(STATE_NAMES).map(([c, name]) => [name, c]));
  shapes = new Map();
  for (const g of objects.states.geometries) {
    const c = code.get(g.properties.name);
    const polygons = (g.type === "Polygon" ? [g.arcs] : g.arcs) as number[][][];
    if (c) shapes.set(c, { type: "MultiPolygon", coordinates: polygons.map((rings) => rings.map(ring)) });
  }
  return shapes;
}

export const ringsOf = (g: Polygon | MultiPolygon): Position[][] => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat());

export function boxOf(codes: readonly string[]): Box | null {
  let box: Box | null = null;
  for (const c of codes) {
    const shape = stateShapes().get(c);
    if (!shape) continue;
    for (const ring of ringsOf(shape))
      for (const [x, y] of ring as [number, number][]) {
        // Alaska's last islands lie past the date line; a box around both sides would hold the whole globe.
        if (x > 0) continue;
        box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
      }
  }
  return box;
}

/** Whether a point lies in a shape: inside an odd number of its rings, since a hole is a ring too. */
function holds(rings: readonly Position[][], [x, y]: [number, number]): boolean {
  let odd = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i] as [number, number];
      const [bx, by] = ring[j] as [number, number];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    }
  return odd;
}

/** Degrees between two points looked at on a shape's edge: a long straight one can cross a state without a corner in it. */
const STEP = 0.25;
const alongEdges = (ring: readonly Position[]) =>
  ring.flatMap(([x, y], i): [number, number][] => {
    const [px, py] = ring[Math.max(0, i - 1)] as [number, number];
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x! - px), Math.abs(y! - py)) / STEP));
    return Array.from({ length: n }, (_, k) => [px + ((x! - px) * (k + 1)) / n, py + ((y! - py) * (k + 1)) / n]);
  });

/** Whether the shapes cover any part of the states themselves, not just of a box around them. No states named: the map of the country fits. */
export function reaches(shapesOnMap: readonly (Polygon | MultiPolygon)[], codes: readonly string[]): boolean {
  if (!codes.length) return shapesOnMap.length > 0;
  const states = codes.flatMap((c) => {
    const [shape, box] = [stateShapes().get(c), boxOf([c])];
    return shape && box ? [{ rings: ringsOf(shape), box }] : [];
  });
  return shapesOnMap.some((g) => {
    const rings = ringsOf(g);
    const edge = rings.flatMap(alongEdges);
    return states.some(
      ({ rings: state, box: [w, s, e, n] }) =>
        edge.some((p) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n && holds(state, p)) ||
        // The state may lie inside the shape, or an island of it.
        state.some((ring) => holds(rings, ring[0] as [number, number])),
    );
  });
}
