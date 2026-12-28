/**
 * Makes a tile of the world's map small: only what our style (./style) draws or the app reads stays, which is a fifth
 * of a tile zoomed out and about half of one close in. Names stay in English, Spanish and as people there write them.
 * CARTO's tiles, which stand in for ours, have all of it, so the same style draws both.
 */
import { pointAt, pointOf, readTile, writeTile, type Feature, type Layer, type Props } from "./mvt";
import { linesOf } from "./shapes";
import { BIG_GREENS, GREENS, OPEN, PLATES, SIGHTS, TOWNS } from "./style";

const greens = new Set(GREENS);
const bigGreens = new Set(BIG_GREENS);
const towns = new Set(TOWNS);
const open = new Set(OPEN);
const sights = new Set([...OPEN, ...SIGHTS]);
const MAIN = new Set(["primary", "trunk", "secondary", "tertiary"]);

/**
 * A road's number as its plate has it. Where two highways share a road the world's map has the number of just one, and
 * on some stretches none, while `ref` has all of them ("US 54;US 160"): the first US highway in it is what people call
 * the road. An interstate's number comes first. A business loop or a county's road (US:US:Business, US:FL:Pinellas) has none.
 */
export function numberOf(p: Props): { shield_text: string; network: string } | null {
  const network = String(p.network ?? "");
  const text = String(p.shield_text ?? "");
  if (network === "US:I" && text) return { shield_text: text, network };
  const refs = String(p.ref ?? "").split(";").map((r) => r.trim());
  // Some stretches of an interstate have its number only in here.
  const interstate = refs.map((r) => /^I[ -]?(\d+[A-Z]?)$/.exec(r)?.[1]).find(Boolean);
  if (interstate) return { shield_text: interstate, network: "US:I" };
  for (const ref of refs) {
    const us = /^US[ -]?(\d+[A-Z]?)$/.exec(ref);
    if (us) return { shield_text: us[1]!, network: "US:US" };
  }
  // "US 54 Business" isn't US 54, whatever its network says.
  if (network.startsWith("US:") && refs.some((r) => r.includes(`${text} `))) return null;
  // Today's rule for the rest: also a motorway's abroad, whose network is as short.
  return text && network && network.length <= 5 ? { shield_text: text, network } : null;
}

/** From which zoom on a number is drawn: the interstates', then the US highways', then the rest. */
const firstZoom = (network: string, motorway: boolean) => (network === "US:I" ? 7 : network === "US:US" ? 8 : motorway ? 9 : 10);

const NAMES = ["name", "name:en", "name:es", "script"];
type Rule = (p: Props, z: number, type: Feature["type"]) => readonly string[] | null;

const RULES: Record<string, Rule> = {
  water: (p, z, type) => {
    if (type === 3) return ["kind"];
    // A creek in a concrete bed is a drain or a ditch.
    if (type === 2 && z >= 13 && (p.kind === "drain" || p.kind === "ditch")) return ["kind"];
    // The names, also where the style writes none yet: an open flood warning lights its river by them (river-layer).
    if (type === 2) return z >= 8 && (p.kind === "river" || p.kind === "canal" || p.kind === "stream") ? ["kind", ...NAMES] : null;
    return p.name && p.kind !== "swimming_pool" && p.kind !== "fountain" ? ["kind", ...NAMES] : null;
  },
  boundaries: (p) => (p.kind_detail === 2 || p.kind_detail === 4 || p.kind_detail === 6 || p.kind === "macroregion" ? ["kind", "kind_detail"] : null),
  landuse: (p, z) => ((towns.has(String(p.kind)) && z >= 9 && z <= 12) || (z >= 7 && (z >= 10 ? greens : bigGreens).has(String(p.kind))) ? ["kind"] : null),
  roads: (p, z) => {
    const kind = String(p.kind);
    const detail = String(p.kind_detail);
    const own = ["kind", "kind_detail", ...(p.is_tunnel ? ["is_tunnel"] : [])];
    if (kind === "aeroway") return (detail === "runway" && z >= 11) || (detail === "taxiway" && z >= 13) ? own : null;
    if (kind === "rail") return z >= 11 && (!p.service || z >= 14) ? ["kind", "service", ...(p.is_tunnel ? ["is_tunnel"] : [])] : null;
    if (kind === "path") return z >= 15 && detail !== "sidewalk" && detail !== "crossing" && detail !== "corridor" ? own : null;
    if (kind === "minor_road") return z >= 12 && (detail !== "service" || z >= 15) ? (z >= 15 ? [...own, "name"] : own) : null;
    if (kind !== "highway" && kind !== "major_road") return null;
    if (p.is_link) return z >= 11 ? [...own, "is_link"] : null;
    const named = kind === "highway" || detail === "primary" || detail === "trunk" ? z >= 12 : MAIN.has(detail) && z >= 13;
    if (named) own.push("name");
    // The highways' numbers.
    const number = numberOf(p);
    if (number && (kind === "highway" || detail === "trunk" || detail === "primary") && z >= firstZoom(number.network, kind === "highway")) own.push("shield_text", "network");
    return own;
  },
  // Our own houses come from Overture, from zoom 14.
  buildings: () => null,
  // A spot with a name (kind_detail "locality") is only drawn close in.
  places: (p, z) => p.kind === "locality" && p.kind_detail === "locality" && z < 14 ? null : ["kind", "kind_detail", "min_zoom", "population_rank", ...(p.kind === "locality" && z >= 4 ? ["population", "capital"] : []), ...NAMES],
  pois: (p, z) => {
    if (!p.name) return null;
    if (p.kind === "aerodrome") return z >= 10 && (p.iata || z >= 12) ? ["kind", "iata", ...NAMES] : null;
    if (p.kind === "peak") return z >= 11 ? ["kind", ...NAMES] : null;
    // Farther in than the closest tile there is nothing to wait for.
    if (z < 14) return z >= 10 && open.has(String(p.kind)) && Number(p.min_zoom ?? 0) <= z ? ["kind", "min_zoom", ...NAMES] : null;
    return sights.has(String(p.kind)) ? ["kind", "min_zoom", ...NAMES] : null;
  },
};

/** A name that says the same as another isn't written twice. Spanish falls back on the name itself, English on it too (./style nameIn). */
function pick(p: Props, keys: readonly string[]): Props {
  const out: Props = {};
  for (const k of keys) {
    const v = p[k];
    if (v === undefined) continue;
    if (k === "name:en" && v === p.name) continue;
    if (k === "name:es" && v === (p.script && p["name:en"] !== undefined ? p["name:en"] : p.name)) continue;
    out[k] = v;
  }
  return out;
}

/** The zoom that gets its big towns from the one after it. */
export const FILLED_ZOOM = 7;
/** 50,000 people. */
const BIG_TOWN = 8;

const sameTown = (a: Props, b: Props) => a.name === b.name && a.population === b.population;

/**
 * The world's map keeps only so many towns to a tile, and at zoom 7 it now and then leaves out a big one (Highlands
 * Ranch, with 100,000 people) for a smaller one. Those come from the four tiles below, given with their place in this one.
 */
function addBigTowns(layers: Layer[], below: readonly { dx: number; dy: number; tile: Uint8Array }[]) {
  let places = layers.find((l) => l.name === "places");
  for (const { dx, dy, tile } of below)
    for (const l of readTile(tile, (n) => n === "places"))
      for (const f of l.features) {
        if (f.type !== 1 || f.props.kind !== "locality" || !(Number(f.props.population_rank) >= BIG_TOWN)) continue;
        const at = pointOf(f.shape);
        // Tiles also have their neighbours' towns along the edge.
        if (!at || at[0] < 0 || at[1] < 0 || at[0] >= l.extent || at[1] >= l.extent) continue;
        if (!places) layers.push((places = { name: "places", extent: 4096, features: [] }));
        if (places.features.some((p) => sameTown(p.props, f.props))) continue;
        const k = places.extent / l.extent / 2;
        places.features.push({ ...f, shape: pointAt(Math.round((at[0] + dx * l.extent) * k), Math.round((at[1] + dy * l.extent) * k)) });
      }
}

/** So many houses in a tile of zoom 14, and it's a town: an old farm's or a rail yard's name there is no place people know. */
const BUILT_UP = 200;

function dropSpots(layers: Layer[], tile: Uint8Array, z: number) {
  const places = layers.find((l) => l.name === "places");
  const spot = (f: Feature) => f.props.kind === "locality" && f.props.kind_detail === "locality";
  if (!places?.features.some(spot)) return;
  const houses = readTile(tile, (l) => l === "buildings").reduce((n, l) => n + l.features.length, 0);
  if (houses * 4 ** (z - 14) >= BUILT_UP) places.features = places.features.filter((f) => !spot(f));
}

/** An unpacked tile with only what is needed at its zoom. `below`: the four of the next zoom, for FILLED_ZOOM. `creeks` puts in some it doesn't have (scripts/own-map/creeks.ts), in steps of 1/4096, as `plates` are: the highways' numbers where the roads have none (scripts/own-map/plates.ts). */
export function trimTile(tile: Uint8Array, z: number, below: readonly { dx: number; dy: number; tile: Uint8Array }[] = [], creeks?: (water: Feature[]) => Feature[], plates: Feature[] = []): Uint8Array {
  const all = readTile(tile, (l) => l in RULES && l !== "buildings");
  addBigTowns(all, below);
  if (z >= 14) dropSpots(all, tile, z);
  const layers: Layer[] = all.map((l) => {
    const rule = RULES[l.name]!;
    const features: Feature[] = [];
    for (const f of l.features) {
      const keys = rule(f.props, z, f.type);
      if (keys) features.push({ type: f.type, shape: f.shape, props: pick(l.name === "roads" ? { ...f.props, ...numberOf(f.props) } : f.props, keys) });
    }
    return { ...l, features };
  });
  if (creeks) {
    let water = layers.find((l) => l.name === "water");
    if (!water) layers.push((water = { name: "water", extent: 4096, features: [] }));
    if (water.extent !== 4096) throw new Error(`Water in steps of 1/${water.extent}`);
    water.features = creeks(water.features);
  }
  if (plates.length) layers.push({ name: PLATES, extent: 4096, features: plates });
  return writeTile(layers.filter((l) => l.features.length));
}

/** Licenses that let anyone use an address without naming its source: the public domain ones. */
const FREE = /^(LicenseRef-Public-Domain|LicenseRef-US-Government|CC0|PDDL|CC-PDDC)/i;

export function isFree(sources: unknown): boolean {
  try {
    const list = JSON.parse(String(sources)) as { license?: string }[];
    return list.length > 0 && list.every((s) => FREE.test(String(s.license)));
  } catch {
    return false;
  }
}

/** A floor's height where only their number is known, m. */
const FLOOR_M = 3.3;
/** Whole meters, half ones for houses; none where it isn't known or can't be. */
const meters = (v: number) => (v > 0 && v < 1000 ? (v < 10 ? Math.max(1, Math.round(v * 2) / 2) : Math.round(v)) : 0);
/** `h`, how high it reaches, and `m`, where it begins when that isn't the ground. What isn't known is guessed by guessHeights. */
function heights(p: Props): Props {
  const h = meters(Number(p.height ?? 0) || Number(p.num_floors ?? 0) * FLOOR_M);
  const m = meters(Number(p.min_height ?? 0) || Number(p.min_floor ?? 0) * FLOOR_M);
  return { ...(h && { h }), ...(h && m && m < h && { m }) };
}

/** The usual height (m) of houses up to so many square meters, from 2.7 million in the US whose height is known. */
const USUAL: [upTo: number, height: number][] = [[60, 3.5], [400, 5], [800, 6], [6000, 7], [15_000, 7.5], [Infinity, 8.5]];
/** Houses this close (m) and between half and twice as big say more: 1.3 m off on average, where the size alone is 1.7. */
const NEAR_M = 150;
const ENOUGH = 3;

/** Gives the houses nobody knows the height of one, and says so (`g`). `side`: a tile's, m. */
function guessHeights(houses: Layer, side: number) {
  const scale = side / houses.extent;
  const key = (x: number, y: number) => `${Math.floor(x / NEAR_M)} ${Math.floor(y / NEAR_M)}`;
  const known = new Map<string, { x: number; y: number; area: number; h: number }[]>();
  const open: { f: Feature; x: number; y: number; area: number }[] = [];
  for (const f of houses.features) {
    const ring = linesOf(f.shape)[0];
    if (!ring) continue;
    let [area, x, y] = [0, 0, 0];
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length]!;
      area += ax * by - bx * ay;
      x += (ax * scale) / ring.length;
      y += (ay * scale) / ring.length;
    });
    const house = { x, y, area: (Math.abs(area) / 2) * scale * scale };
    // One in parts is drawn by its parts.
    if (f.props.p && !f.props.h) continue;
    if (!f.props.h) open.push({ ...house, f });
    else known.set(key(x, y), [...(known.get(key(x, y)) ?? []), { ...house, h: Number(f.props.h) }]);
  }
  for (const { f, x, y, area } of open) {
    const like: number[] = [];
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const n of known.get(key(x + dx * NEAR_M, y + dy * NEAR_M)) ?? []) if (n.area > area / 2 && n.area < area * 2 && Math.hypot(n.x - x, n.y - y) < NEAR_M) like.push(n.h);
    const h = like.length >= ENOUGH ? like.sort((a, b) => a - b)[like.length >> 1]! : USUAL.find(([upTo]) => area < upTo)![1];
    f.props = { ...f.props, h, g: 1 };
  }
}

/**
 * A square's houses with what is known of their heights, and its house numbers, in a tile each. One that is mapped in parts is there
 * twice: whole for the flat map (`p`: it has parts), and its parts, which only the map in 3D draws. The style before that
 * leaves them out by their `kind`, as it does CARTO's. A number is only taken if its license is public domain; `left`
 * counts those that aren't. `side`, a tile's in meters, has the heights nobody knows guessed.
 */
export function trimHouses(buildings: Uint8Array | null, addresses: Uint8Array | null, side?: number): { tile: Uint8Array; numberTile: Uint8Array; houses: number; numbers: number; left: number } {
  const houses: Layer = { name: "buildings", extent: 4096, features: [] };
  const numbers: Layer = { name: "housenumber", extent: 4096, features: [] };
  let left = 0;
  const parts: Feature[] = [];
  const yes = (v: unknown) => String(v).toLowerCase() === "true";
  for (const l of buildings ? readTile(buildings, (n) => n === "building" || n === "building_part") : []) {
    houses.extent = l.extent;
    for (const f of l.features) {
      if (f.type !== 3 || yes(f.props.is_underground)) continue;
      const props = heights(f.props);
      if (l.name === "building") houses.features.push({ type: 3, shape: f.shape, props: { ...props, ...(yes(f.props.has_parts) && { p: 1 }) } });
      else parts.push({ type: 3, shape: f.shape, props: { ...props, kind: "building_part" } });
    }
  }
  if (side) guessHeights(houses, side);
  const count = houses.features.length;
  houses.features.push(...parts);
  for (const l of addresses ? readTile(addresses) : []) {
    numbers.extent = l.extent;
    for (const f of l.features) {
      if (f.type !== 1 || !f.props.number) continue;
      if (isFree(f.props.sources)) numbers.features.push({ type: 1, shape: f.shape, props: { n: String(f.props.number) } });
      else left++;
    }
  }
  return { tile: writeTile([houses]), numberTile: writeTile([numbers]), houses: count, numbers: numbers.features.length, left };
}
