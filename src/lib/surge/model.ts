import { type BBox, type LatLon, pointInRing } from "../geo";
import type { SurgeMap } from "./when";

/**
 * How high the sea may stand above the ground: the National Hurricane Center's forecast while a storm is near (its
 * "Potential Storm Surge Flooding" map), and its risk maps for hurricanes of each category. Both come from NOAA's map
 * server as pictures with one color for each height, both in the public domain.
 */
const TROPICAL = "https://mapservices.weather.noaa.gov/tropical/rest/services/tropical";
const FORECAST = `${TROPICAL}/NHC_tropical_weather/MapServer`;
const RISK = `${TROPICAL}/StormSurgeRisk/MapServer`;

/** What a spot of the map says. */
export const SURGE = {
  /** Nothing on this map: no water from the sea, less than a foot (NOAA leaves that out), or not worked out here at all. Never "dry". */
  none: 0,
  to3: 1,
  to6: 2,
  to9: 3,
  over9: 4,
  /** Behind a levee, where the Hurricane Center works out no height. */
  levee: 5,
} as const;
export type Surge = (typeof SURGE)[keyof typeof SURGE];

/** NOAA's colors: the forecast's and the risk maps' differ a little. */
const COLORS: readonly (readonly [number, number, number, Surge])[] = [
  [0, 112, 255, SURGE.to3],
  [255, 255, 0, SURGE.to6],
  [255, 255, 115, SURGE.to6],
  [255, 170, 0, SURGE.to9],
  [255, 85, 0, SURGE.over9],
  [255, 0, 0, SURGE.over9],
  [230, 0, 0, SURGE.over9],
  [156, 156, 156, SURGE.levee],
];
/** Squared: farther than this from all of them, a color isn't one of them. */
const NEAR = 40 ** 2;

/** A square's picture is this wide, and drawn as wide. */
export const SQUARE = 512;
export const SURGE_MIN_ZOOM = 5;
/** Here a pixel is some 17 m, about as fine as NOAA's own. Closer in, this one is enlarged. */
export const SURGE_MAX_ZOOM = 12;

/**
 * The storms' places on the server, by the Hurricane Center's own names for them: the outline with its date, and the
 * picture. Hawaii has surge watches too, and a storm that comes to it may keep its East Pacific place.
 */
export const SLOTS = ["AT", "EP", "CP"].flatMap((ocean, o) => [0, 1, 2, 3, 4].map((i) => ({ bin: `${ocean}${i + 1}`, outline: 24 + 26 * (5 * o + i), picture: 25 + 26 * (5 * o + i) })));

/** A storm the Hurricane Center has a surge map for. */
export interface SurgeStorm {
  /** The layer with its picture. */
  layer: number;
  /** When NOAA's file is from (ISO). */
  at: string;
  bounds: BBox;
  /** The largest pixel NOAA's server draws it at, in meters; null when it doesn't say. */
  coarsest: number | null;
  /** The areas the map is of, each with its holes. In its box, but outside of them, nothing is known. */
  areas: [number, number][][][];
  /** The storm's place, "AT1", and its name by the Hurricane Center's list; null when that can't be told. */
  bin: string;
  name: string | null;
  /** The list has no other storm in that ocean: a surge warning there can only be this one's. */
  only: boolean;
}
export interface SurgeStatus {
  storms: SurgeStorm[];
}
/** The storms there are, with a surge map or without. */
export type NamedStorm = { name: string; bin: string | null };

/** New maps come with each full advisory, every six hours. One that missed two of them says nothing about now. */
export const TOO_OLD_MS = 13 * 3_600_000;

export const outlineUrl = (layer: number) =>
  `${FORECAST}/${layer}/query?${new URLSearchParams({ where: "1=1", outFields: "name,idp_filedate,maxps", returnGeometry: "true", outSR: "4326", maxAllowableOffset: "0.01", f: "json" })}`;

/** The storm in one place of the server, or null when it's empty. Throws on an answer that isn't one: ArcGIS sends its errors with status 200. */
export function parseOutline(raw: unknown, { bin, picture: layer }: { bin: string; picture: number }, now: number, storms: readonly NamedStorm[] | null): SurgeStorm | null {
  const { features } = raw as { features?: { attributes?: { idp_filedate?: unknown; maxps?: unknown }; geometry?: { rings?: [number, number][][] } }[] };
  if (!Array.isArray(features)) throw new Error("NOAA's surge map gave no list");
  let at = 0;
  let coarsest = Infinity;
  let unsaid = false;
  const b = { west: 180, south: 90, east: -180, north: -90 };
  const areas: SurgeStorm["areas"] = [];
  for (const f of features) {
    const time = f.attributes?.idp_filedate;
    const rings = f.geometry?.rings ?? [];
    const points = rings.flat();
    if (typeof time !== "number" || !points.length) throw new Error("NOAA's surge map has no date or outline");
    if (now - time > TOO_OLD_MS) continue;
    const most = f.attributes?.maxps;
    // In degrees where the map is kept in degrees.
    const meters = typeof most === "number" ? (most < 1 ? most * DEGREE_M : most) : 0;
    // Finer than our finest squares: hardly true, and believed it would keep the map away at every zoom. The proof finds out.
    if (meters >= FINEST_M) coarsest = Math.min(coarsest, meters);
    else unsaid = true;
    // Pictures of two times in one: the older one's counts, for its age.
    at = at ? Math.min(at, time) : time;
    areas.push(rings);
    for (const [lon, lat] of points) {
      b.west = Math.min(b.west, lon);
      b.east = Math.max(b.east, lon);
      b.south = Math.min(b.south, lat);
      b.north = Math.max(b.north, lat);
    }
  }
  if (!at) return null;
  const ocean = storms?.filter((s) => s.bin?.slice(0, 2) === bin.slice(0, 2));
  // One without a place could be anywhere.
  const only = ocean?.length === 1 && ocean[0]!.bin === bin && storms!.every((s) => s.bin);
  return { layer, at: new Date(at).toISOString(), bounds: b, coarsest: unsaid ? null : coarsest, areas, bin, name: storms?.find((s) => s.bin === bin)?.name ?? null, only };
}

/** Those that are recent enough to say something about now. A page without a connection keeps its last list. */
export const stillGood = (storms: readonly SurgeStorm[], now: number) => storms.filter((s) => now - Date.parse(s.at) <= TOO_OLD_MS);

const plain = (s: string) => ` ${s.toLowerCase().replace(/[^a-z]+/g, " ")} `;
export type Reach = /** The map of this warning's own storm is of this place. */ "own" | /** A map is of this place; whose storm the warning is about isn't known. */ "some" | "none";
/** Whether a map says anything about a place whose surge warning reads `text`. */
export function reachOf(storms: readonly SurgeStorm[], { lat, lon }: LatLon, text: string): Reach {
  // An area's rings together, as ArcGIS means them: a hole is outside. Each area by itself: two pictures of a storm may overlap.
  const here = storms.filter((s) => s.areas.some((rings) => rings.filter((r) => pointInRing(lon, lat, r)).length % 2 === 1));
  if (!here.length) return "none";
  const words = plain(text);
  const named = (s: SurgeStorm) => s.name !== null && words.includes(plain(s.name));
  return here.some((s) => named(s) || (s.only && !storms.some(named))) ? "own" : "some";
}

/** One map: the forecast as it is now, or a category's. */
export interface SurgeSource {
  /** In our addresses. A new forecast of any of its storms has another one, so a kept square is never an old forecast's. */
  id: string;
  /** Where two storms' maps overlap the higher water counts. */
  pictures: SurgePicture[];
}
export interface SurgePicture {
  server: string;
  layer: number;
  bounds: BBox;
  /** As in SurgeStorm: from farther out the server answers with an empty picture, also where there is water. */
  coarsest: number | null;
}

export const FORECAST_ID = /^now(-\d{2,3}\.[0-9a-z]{6,8}){1,15}$/;
export function forecastSource({ storms }: Pick<SurgeStatus, "storms">): SurgeSource | null {
  if (!storms.length) return null;
  return { id: `now${storms.map((s) => `-${s.layer}.${Math.floor(Date.parse(s.at) / 1000).toString(36)}`).join("")}`, pictures: storms.map((s) => ({ server: FORECAST, layer: s.layer, bounds: s.bounds, coarsest: s.coarsest })) };
}

const box = (west: number, south: number, east: number, north: number): BBox => ({ west, south, east, north });
/** The risk maps' layers, category 1 first. Hawaii's end with 4 and Southern California's with 2. `coarsest`: "MaxPS" in the server's own lists, December 2026. */
const RISK_AREAS: readonly { at: BBox; coarsest: number; layers: readonly number[] }[] = [
  { at: box(-98.5, 24, -66, 46), coarsest: 12_800, layers: [5, 9, 13, 17, 21] },
  { at: box(-68.5, 17, -64, 19), coarsest: 360, layers: [26, 30, 34, 38, 42] },
  { at: box(-161, 18.5, -154, 22.7), coarsest: 1_448, layers: [90, 94, 98, 102] },
  { at: box(-121.5, 32, -116.5, 35.5), coarsest: 1_602, layers: [107, 111] },
  { at: box(144, 13, 146, 15.5), coarsest: 137, layers: [116, 120, 124, 128, 132] },
  { at: box(-171.5, -15, -168, -13.5), coarsest: 121, layers: [137, 141, 145, 149, 153] },
];

export const isCategory = (v: string): v is Exclude<SurgeMap, "auto" | "off"> => /^[1-5]$/.test(v);

export function riskSource(category: string): SurgeSource | null {
  if (!isCategory(category)) return null;
  return { id: `category-${category}`, pictures: RISK_AREAS.filter((a) => a.layers.length >= +category).map((a) => ({ server: RISK, layer: a.layers[+category - 1]!, bounds: a.at, coarsest: a.coarsest })) };
}

export interface Tile {
  z: number;
  x: number;
  y: number;
}

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
export const boundsOf = ({ z, x, y }: Tile): BBox => box(lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z));
const touch = (a: BBox, b: BBox) => a.west < b.east && b.west < a.east && a.south < b.north && b.south < a.north;

const R = 20037508.342789244;
const DEGREE_M = R / 180;
/** A pixel of the closest squares. */
const FINEST_M = (2 * R) / SQUARE / 2 ** SURGE_MAX_ZOOM;
function exportUrl({ server, layer }: SurgePicture, bbox: readonly number[], side: number): string {
  return `${server}/export?${new URLSearchParams({ bbox: bbox.join(), bboxSR: "3857", imageSR: "3857", size: `${side},${side}`, format: "png32", transparent: "true", f: "image", layers: `show:${layer}` })}`;
}
export function pictureUrl(p: SurgePicture, { z, x, y }: Tile): string {
  const w = (2 * R) / 2 ** z;
  return exportUrl(p, [-R + x * w, R - (y + 1) * w, -R + (x + 1) * w, R - y * w], SQUARE);
}

/** The first zoom at which NOAA's server draws a picture. */
export const drawnFrom = ({ coarsest }: Pick<SurgePicture, "coarsest">) => (coarsest ? Math.max(SURGE_MIN_ZOOM, Math.ceil(Math.log2((2 * R) / SQUARE / coarsest))) : SURGE_MIN_ZOOM);

/** The pictures that reach into a square and are drawn at its zoom. */
export const picturesFor = (source: SurgeSource, tile: Tile): SurgePicture[] => {
  const at = boundsOf(tile);
  return source.pictures.filter((p) => tile.z >= drawnFrom(p) && touch(p.bounds, at));
};
/** Whether a map in view is only drawn closer in than `zoom`: until then its coast is empty, which mustn't pass for "no water". */
export const tooFar = (source: SurgeSource, view: BBox, zoom: number) => source.pictures.some((p) => Math.floor(zoom) < drawnFrom(p) && touch(p.bounds, view));
/** The first zoom at which the server draws even the smallest of the risk maps we know. */
const SURE_ZOOM = 10;
/** Whether a map in view may be empty at `zoom` because of that, and NOAA doesn't say from where on it draws it. */
export const maybeTooFar = (source: SurgeSource, view: BBox, zoom: number) => Math.floor(zoom) < SURE_ZOOM && source.pictures.some((p) => !p.coarsest && touch(p.bounds, view));
/** Whether any of a map is in view. */
export const inView = (source: SurgeSource, view: BBox) => source.pictures.some((p) => touch(p.bounds, view));

export interface Pixels {
  width: number;
  height: number;
  rgba: Uint8Array | Uint8ClampedArray;
}

function classOf(r: number, g: number, b: number): Surge | null {
  let best: Surge | null = null;
  let least = NEAR;
  for (const [cr, cg, cb, is] of COLORS) {
    const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (d <= least) {
      least = d;
      best = is;
    }
  }
  return best;
}

/** One picture's heights. Throws on colors NOAA didn't have so far: guessed at, 9 feet could turn into 3. */
export function readSurge({ width, height, rgba }: Pixels, side = SQUARE): Uint8Array {
  if (width !== side || height !== side) throw new Error("NOAA's surge picture has the wrong size");
  const out = new Uint8Array(width * height);
  const known = new Map<number, Surge | null>();
  let strange = 0;
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    if (rgba[p + 3]! < 128) continue;
    const key = (rgba[p]! << 16) | (rgba[p + 1]! << 8) | rgba[p + 2]!;
    let is = known.get(key);
    if (is === undefined) known.set(key, (is = classOf(rgba[p]!, rgba[p + 1]!, rgba[p + 2]!)));
    if (is === null) strange++;
    else out[i] = is;
  }
  if (strange > out.length / 5000) throw new Error("NOAA's surge picture has new colors");
  return out;
}

/** Higher water counts, and any height more than "behind a levee". */
const RANK = [0, 2, 3, 4, 5, 1];
export const higher = (a: number, b: number) => (RANK[b]! > RANK[a]! ? b : a);

const PROOF = 1024;
/** Degrees to a side of a part, where the server doesn't say from how far it draws a map. */
const PART = 0.5;
const MOST_PARTS = 100;
const mercator = (lat: number) => (R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / Math.PI;
const proofUrl = (p: SurgePicture, b: BBox) => exportUrl(p, [(b.west * R) / 180, mercator(b.south), (b.east * R) / 180, mercator(b.north)], PROOF);
function partsOf({ west, south, east, north }: BBox, side: number): BBox[] {
  const cols = Math.ceil((east - west) / side);
  // A degree of latitude is longer on this map the farther from the equator.
  const rows = Math.ceil((north - south) / side / Math.cos((Math.max(Math.abs(north), Math.abs(south)) * Math.PI) / 180));
  const out: BBox[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(box(west + ((east - west) * x) / cols, south + ((north - south) * y) / rows, west + ((east - west) * (x + 1)) / cols, south + ((north - south) * (y + 1)) / rows));
  return out.slice(0, MOST_PARTS);
}

type AskPixels = (url: string) => Promise<Pixels>;
/**
 * Whether there is anything in a picture at all. NOAA's server answers with an empty one, status 200, for a layer that
 * has no data yet and for one that doesn't exist: taken for a forecast, a whole coast would read "no water". So the
 * whole of it is asked for once, small, and if that is empty its parts, one after the other, each at a scale the server
 * draws. Throws without any water.
 */
export async function proveSurge(p: SurgePicture, pixels: AskPixels): Promise<void> {
  const wet = async (b: BBox) => readSurge(await pixels(proofUrl(p, b)), PROOF).some((c) => c !== SURGE.none && c !== SURGE.levee);
  if (await wet(p.bounds)) return;
  const side = p.coarsest ? (p.coarsest * PROOF * 0.95) / DEGREE_M : PART;
  for (const part of partsOf(p.bounds, side)) if (await wet(part)) return;
  throw new Error("NOAA's surge map is empty");
}

const PROVE_AGAIN_MS = 2 * 60_000;
/**
 * Asks for squares, each picture proven once before (and again a while after that failed). A square needs the proof of the
 * pictures that reach into it, not of another coast's storm. One of those empty is an error, also with water in the
 * other: whose storm is missing isn't known here.
 */
export function surgeAsker(pixels: AskPixels, now = Date.now): (source: SurgeSource, tile: Tile) => Promise<Uint8Array | null> {
  const asked = new Map<string, { proof: Promise<void>; until: number }>();
  const prove = (id: string, p: SurgePicture): Promise<void> => {
    const key = `${id}/${p.layer}`;
    const had = asked.get(key);
    if (had && had.until > now()) return had.proof;
    const entry = { proof: proveSurge(p, pixels), until: Infinity };
    entry.proof.catch(() => (entry.until = now() + PROVE_AGAIN_MS));
    if (asked.size > 60) asked.delete(asked.keys().next().value!);
    asked.set(key, entry);
    return entry.proof;
  };
  return async (source, tile) => {
    const pictures = picturesFor(source, tile);
    await Promise.all(pictures.map((p) => prove(source.id, p)));
    return askSurge(pictures, tile, pixels);
  };
}

/** A square's heights, one byte each. Null: no map reaches here. */
export async function askSurge(pictures: readonly SurgePicture[], tile: Tile, pixels: AskPixels): Promise<Uint8Array | null> {
  let all: Uint8Array | null = null;
  for (const p of pictures) {
    const one = readSurge(await pixels(pictureUrl(p, tile)));
    if (!all) all = one;
    else for (let i = 0; i < one.length; i++) all[i] = higher(all[i]!, one[i]!);
  }
  return all;
}

export const goodTile = ({ z, x, y }: Tile) => [z, x, y].every(Number.isInteger) && z >= SURGE_MIN_ZOOM && z <= SURGE_MAX_ZOOM && x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z;

/** On the map, by height: deeper blue, then violet and pink. Not NOAA's yellow to red: those are our warnings' and the radar's. */
export const PAINT: Readonly<Record<Exclude<Surge, 0>, readonly [number, number, number]>> = {
  1: [104, 182, 240],
  2: [48, 96, 220],
  3: [124, 44, 208],
  4: [214, 24, 140],
  5: [140, 140, 140],
};
export const css = (is: Exclude<Surge, 0>) => `rgb(${PAINT[is].join(" ")})`;
