/**
 * In which states an area lies, and off which ones at sea. The hazard map's alerts come without a word of it (they have
 * their outline, the office and the times): this reads it off the outline, to about three kilometres.
 */
import type { WeatherAlert } from "./api/types";
import type { StatePart } from "./auto-outlook/types";
import { unpackBy, type Ring } from "./packed-ring";
import { STATE_OUTLINES } from "./us-states-data";

type Corners = number[][];
/** An outline as the lines run over the map: all of its corners, and the box around them. */
interface Area {
  ring: Corners;
  west: number;
  east: number;
  south: number;
  north: number;
}

interface State {
  code: string;
  rings: Ring[];
  box: Omit<Ring, "x" | "y">;
}
let states: State[] | undefined;
const boxOf = (of: readonly Omit<Ring, "x" | "y">[]) => ({ west: Math.min(...of.map((r) => r.west)), east: Math.max(...of.map((r) => r.east)), south: Math.min(...of.map((r) => r.south)), north: Math.max(...of.map((r) => r.north)) });
const known = () =>
  (states ??= Object.entries(STATE_OUTLINES).map(([code, packed]) => {
    const rings = packed.map(unpackBy(100));
    return { code, rings, box: boxOf(rings) };
  }));

const inRing = ({ x, y, west, east, south, north }: Ring, lon: number, lat: number) => {
  if (lon < west || lon > east || lat < south || lat > north) return false;
  let inside = false;
  for (let i = 0, j = x.length - 1; i < x.length; j = i++) if (y[i]! > lat !== y[j]! > lat && lon < ((x[j]! - x[i]!) * (lat - y[i]!)) / (y[j]! - y[i]!) + x[i]!) inside = !inside;
  return inside;
};
const inCorners = (ring: Corners, lon: number, lat: number) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a[1]! > lat !== b[1]! > lat && lon < ((b[0]! - a[0]!) * (lat - a[1]!)) / (b[1]! - a[1]!) + a[0]!) inside = !inside;
  }
  return inside;
};

const holds = ({ rings, box: b }: State, lon: number, lat: number) => lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north && rings.some((r) => inRing(r, lon, lat));
/** Where the last spot was, the next one mostly is too. */
let last: State | undefined;
const stateOf = (lon: number, lat: number) => (last && holds(last, lon, lat) ? last : (last = known().find((s) => holds(s, lon, lat))))?.code;

/** The state whose border or shore is nearest to a spot, and how far that is, in degrees of latitude. */
function nearest(lon: number, lat: number): { code: string; far: number } {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = { code: "", far: Infinity };
  // The Aleutians go on past 180°.
  const east = (x: number) => (((x - lon + 540) % 360) - 180) * k;
  for (const { code, rings } of known())
    for (const { x, y, south, north } of rings) {
      if (south - lat > best.far || lat - north > best.far) continue;
      let ax = east(x[x.length - 1]!);
      let ay = y[y.length - 1]! - lat;
      for (let i = 0; i < x.length; i++) {
        const bx = east(x[i]!);
        const by = y[i]! - lat;
        const dx = bx - ax;
        const dy = by - ay;
        const length = dx * dx + dy * dy;
        const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
        const far = Math.sqrt((ax + t * dx) ** 2 + (ay + t * dy) ** 2);
        if (far < best.far) best = { code, far };
        ax = bx;
        ay = by;
      }
    }
  return best;
}

const areasOf = (g: NonNullable<WeatherAlert["geometry"]>): Area[] =>
  (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap(([ring]) => {
    if (!ring?.length) return [];
    const [x, y] = [ring.map((p) => p[0]!), ring.map((p) => p[1]!)];
    return [{ ring, west: Math.min(...x), east: Math.max(...x), south: Math.min(...y), north: Math.max(...y) }];
  });

/** Spots spread evenly over an area: this many squared when it fills its box. */
const SPOTS = 5;
function* spotsIn({ ring, west, east, south, north }: Area): Generator<[lon: number, lat: number]> {
  for (let i = 0; i < SPOTS; i++)
    for (let j = 0; j < SPOTS; j++) {
      const [lon, lat] = [west + ((i + 0.5) / SPOTS) * (east - west), south + ((j + 0.5) / SPOTS) * (north - south)];
      if (inCorners(ring, lon, lat)) yield [lon, lat];
    }
}
const middle = ({ west, east, south, north }: Area): [number, number] => [(west + east) / 2, (south + north) / 2];

/** So much of an area drawn by hand has to lie in a state for it to count: our borders are a little rough. */
const SHARE = 0.15;
/** A stretch of water this near a state's shore is off that state, in degrees of latitude: about 8 km. */
const SHORE = 0.07;
/** No state is that near: the islands of Micronesia, Palau and the Marshalls, for which the weather service warns too. */
const FAR = 3;
/** North of all of them but Alaska. */
const ALASKA = 50;

/** Of one area on land. A forecast zone or a county lies in one state; a flood is drawn by hand, across a border too. */
function onLand(area: Area, drawn: boolean): string[] {
  if (area.south > ALASKA) return ["AK"];
  const count = new Map<string, number>();
  let all = 0;
  for (const [lon, lat] of spotsIn(area)) {
    const code = stateOf(lon, lat);
    if (!code) continue;
    count.set(code, (count.get(code) ?? 0) + 1);
    all++;
  }
  // A strip too narrow for any of the spots, or an islet that isn't in our outlines.
  if (!all) {
    const [lon, lat] = middle(area);
    const { code, far } = nearest(lon, lat);
    return far < FAR ? [stateOf(lon, lat) ?? code] : [];
  }
  const most = [...count].sort((x, y) => y[1] - x[1]);
  return (drawn ? most.filter(([, n]) => n >= SHARE * all) : most.slice(0, 1)).map(([code]) => code);
}

/** Of one stretch of water: every state whose shore it touches, or else the nearest. */
function offShore(area: Area): string[] {
  if (area.south > ALASKA) return ["AK"];
  const near = new Set<string>();
  const beside = (r: State["box"]) => r.west <= area.east + SHORE && r.east >= area.west - SHORE && r.south <= area.north + SHORE && r.north >= area.south - SHORE;
  for (const { code, rings, box } of known())
    for (const r of beside(box) ? rings : []) {
      if (near.has(code) || !beside(r)) continue;
      let touches = 0;
      for (let i = 0; i < r.x.length; i++) {
        const [lon, lat] = [r.x[i]!, r.y[i]!];
        if (lon < area.west - SHORE || lon > area.east + SHORE || lat < area.south - SHORE || lat > area.north + SHORE) continue;
        const k = Math.cos((lat * Math.PI) / 180);
        if ((inCorners(area.ring, lon, lat) || area.ring.some(([x, y]) => Math.hypot((x! - lon) * k, y! - lat) < SHORE)) && ++touches > 1) break;
      }
      // One corner alone is the end of the neighbour's coast.
      if (touches > 1) near.add(code);
    }
  if (near.size) return [...near];
  const { code, far } = nearest(...middle(area));
  return far < 3 * FAR ? [code] : [];
}

/** The ground inside a ring, in square degrees: enough to say how much of a state is covered. */
const ground = (x: readonly number[], y: readonly number[]) => Math.abs(x.reduce((sum, at, i) => sum + at * y[(i + 1) % y.length]! - x[(i + 1) % x.length]! * y[i]!, 0)) / 2;

type Where = "zones" | "drawn" | "sea";
type Piece = { code: string; area: Area };

/** One state has nearly all of a list of zones from this share on. */
const NEARLY_ALL = 0.99;
/** And then less than this in another, in km², is an islet that our rough borders put there: Fishers Island, New York, is 9. Block Island, a zone of Rhode Island's, is 24, and Washington 150. */
const CRUMB_KM2 = 12;
const km2 = ({ ring, south, north }: Area) => ground(ring.map((p) => p[0]!), ring.map((p) => p[1]!)) * 12_390 * Math.cos((((south + north) / 2) * Math.PI) / 180);
/** The pieces of a list of zones, without a state that only such crumbs fall in. */
function withoutCrumbs(pieces: Piece[]): Piece[] {
  const has = new Map<string, number>();
  for (const { code, area } of pieces) has.set(code, (has.get(code) ?? 0) + km2(area));
  if (has.size < 2) return pieces;
  const shares = [...has.values()];
  const most = Math.max(...shares);
  if (most < NEARLY_ALL * shares.reduce((sum, share) => sum + share, 0)) return pieces;
  return pieces.filter(({ code }) => has.get(code) === most || has.get(code)! >= CRUMB_KM2);
}
const told = { zones: new WeakMap<object, Piece[]>(), drawn: new WeakMap<object, Piece[]>(), sea: new WeakMap<object, Piece[]>() };
/** Every area of an alert with a state it lies in, or off whose coast. `drawn`: by hand, not a list of zones. */
function piecesOf(g: NonNullable<WeatherAlert["geometry"]>, where: Where): Piece[] {
  let pieces = told[where].get(g);
  if (!pieces) {
    pieces = areasOf(g).flatMap((area) => (where === "sea" ? offShore(area) : onLand(area, where === "drawn")).map((code) => ({ code, area })));
    if (where === "zones") pieces = withoutCrumbs(pieces);
    told[where].set(g, pieces);
  }
  return pieces;
}

const size = ({ west, east, south, north }: Area) => (east - west) * (north - south);

/** The states an alert's outline lies in, or off whose coasts; those with the most of it first. */
export function statesOf({ geometry }: Pick<WeatherAlert, "geometry">, where: Where): string[] {
  const share = new Map<string, number>();
  for (const { code, area } of geometry ? piecesOf(geometry, where) : []) share.set(code, (share.get(code) ?? 0) + size(area));
  return [...share].sort((x, y) => y[1] - x[1]).map(([code]) => code);
}

/** An outline that goes on over more than this much of a state isn't in its north or south, and this much of its ground is most of it. */
const MOST = 0.6;

/** The same with the part of each, for "northern Virginia"; null for one it goes through from end to end, or has pieces all over. */
export function partsOf(a: Pick<WeatherAlert, "geometry">, where: Where): { code: string; part: StatePart | null }[] {
  const pieces = a.geometry ? piecesOf(a.geometry, where) : [];
  return statesOf(a, where).map((code) => {
    const { rings, box: own } = known().find((s) => s.code === code)!;
    // The Aleutians go on past 180°.
    const west = (x: number) => (code === "AK" && x > 0 ? x - 360 : x);
    const mine = pieces.filter((p) => p.code === code).map((p) => p.area);
    const whole = code === "AK" ? boxOf(rings.map((r) => ({ ...r, west: west(r.west), east: west(r.east) }))) : own;
    const here = boxOf(mine.map((r) => ({ ...r, west: west(r.west), east: west(r.east) })));
    if (where !== "sea" && mine.reduce((sum, { ring }) => sum + ground(ring.map((p) => p[0]!), ring.map((p) => p[1]!)), 0) > MOST * rings.reduce((sum, r) => sum + ground(r.x, r.y), 0)) return { code, part: "all" };
    /** "n", "s" or "" for the middle; null when it goes on over most of it. */
    const side = (lo: number, hi: number, from: number, to: number, less: string, more: string) => {
      const [a, b] = [lo, hi].map((v) => Math.max(0, Math.min(1, (v - from) / (to - from))));
      return b! - a! > MOST ? null : (a! + b!) / 2 > 0.6 ? more : (a! + b!) / 2 < 0.4 ? less : "";
    };
    const [y, x] = [side(here.south, here.north, whole.south, whole.north, "s", "n"), side(here.west, here.east, whole.west, whole.east, "w", "e")];
    const part = `${y ?? ""}${x ?? ""}`;
    return { code, part: (part || (y == null || x == null ? null : "middle")) as StatePart | null };
  });
}
