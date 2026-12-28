import type { BBox } from "../geo";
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
  /** No water from the sea on this map, or less than a foot, which NOAA leaves out. Never "dry". */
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

/** Atlantic storms' places on the server: the outline with its date, and the picture. The other oceans' have no surge watches. */
export const SLOTS = [24, 50, 76, 102, 128].map((outline) => ({ outline, picture: outline + 1 }));

/** A storm the Hurricane Center has a surge map for. */
export interface SurgeStorm {
  /** The layer with its picture. */
  layer: number;
  /** When NOAA's file is from (ISO). */
  at: string;
  bounds: BBox;
}
export interface SurgeStatus {
  storms: SurgeStorm[];
}

/** New maps come with each full advisory, every six hours. One that missed two of them says nothing about now. */
export const TOO_OLD_MS = 13 * 3_600_000;

export const outlineUrl = (layer: number) =>
  `${FORECAST}/${layer}/query?${new URLSearchParams({ where: "1=1", outFields: "name,idp_filedate", returnGeometry: "true", outSR: "4326", maxAllowableOffset: "0.05", f: "json" })}`;

/** The storm in one place of the server, or null when it's empty. Throws on an answer that isn't one: ArcGIS sends its errors with status 200. */
export function parseOutline(raw: unknown, layer: number, now: number): SurgeStorm | null {
  const { features } = raw as { features?: { attributes?: { idp_filedate?: unknown }; geometry?: { rings?: [number, number][][] } }[] };
  if (!Array.isArray(features)) throw new Error("NOAA's surge map gave no list");
  let at = 0;
  const b = { west: 180, south: 90, east: -180, north: -90 };
  for (const f of features) {
    const time = f.attributes?.idp_filedate;
    const points = f.geometry?.rings?.flat() ?? [];
    if (typeof time !== "number" || !points.length) throw new Error("NOAA's surge map has no date or outline");
    if (now - time > TOO_OLD_MS) continue;
    at = Math.max(at, time);
    for (const [lon, lat] of points) {
      b.west = Math.min(b.west, lon);
      b.east = Math.max(b.east, lon);
      b.south = Math.min(b.south, lat);
      b.north = Math.max(b.north, lat);
    }
  }
  return at ? { layer, at: new Date(at).toISOString(), bounds: b } : null;
}

/** One map: the forecast as it is now, or a category's. */
export interface SurgeSource {
  /** In our addresses. A new forecast has another one, so a kept square is never an old forecast's. */
  id: string;
  /** The layers of each picture; where two storms' maps overlap the higher water counts. */
  pictures: { server: string; layers: readonly number[]; bounds: readonly BBox[] }[];
}

export function forecastSource({ storms }: SurgeStatus): SurgeSource | null {
  if (!storms.length) return null;
  return { id: `now-${Math.max(...storms.map((s) => Date.parse(s.at)))}`, pictures: storms.map((s) => ({ server: FORECAST, layers: [s.layer], bounds: [s.bounds] })) };
}

const box = (west: number, south: number, east: number, north: number): BBox => ({ west, south, east, north });
/** The risk maps' layers, category 1 first. Hawaii's end with 4 and Southern California's with 2. */
const RISK_AREAS: readonly { at: BBox; layers: readonly number[] }[] = [
  { at: box(-98.5, 24, -66, 46), layers: [5, 9, 13, 17, 21] },
  { at: box(-68.5, 17, -64, 19), layers: [26, 30, 34, 38, 42] },
  { at: box(-161, 18.5, -154, 22.7), layers: [90, 94, 98, 102] },
  { at: box(-121.5, 32, -116.5, 35.5), layers: [107, 111] },
  { at: box(144, 13, 146, 15.5), layers: [116, 120, 124, 128, 132] },
  { at: box(-171.5, -15, -168, -13.5), layers: [137, 141, 145, 149, 153] },
];

export const isCategory = (v: string): v is Exclude<SurgeMap, "auto" | "off"> => /^[1-5]$/.test(v);

export function riskSource(category: string): SurgeSource | null {
  if (!isCategory(category)) return null;
  const areas = RISK_AREAS.filter((a) => a.layers.length >= +category);
  return { id: `category-${category}`, pictures: [{ server: RISK, layers: areas.map((a) => a.layers[+category - 1]!), bounds: areas.map((a) => a.at) }] };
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
export function pictureUrl(server: string, layers: readonly number[], { z, x, y }: Tile): string {
  const w = (2 * R) / 2 ** z;
  const bbox = [-R + x * w, R - (y + 1) * w, -R + (x + 1) * w, R - y * w].join();
  return `${server}/export?${new URLSearchParams({ bbox, bboxSR: "3857", imageSR: "3857", size: `${SQUARE},${SQUARE}`, format: "png32", transparent: "true", f: "image", layers: `show:${layers.join()}` })}`;
}

/** Whether any of a map is in view. */
export const inView = (source: SurgeSource, view: BBox) => source.pictures.some((p) => p.bounds.some((b) => touch(b, view)));

/** What has to be asked for a square; nothing where no map reaches. */
export const picturesFor = (source: SurgeSource, tile: Tile): string[] => {
  const at = boundsOf(tile);
  return source.pictures.filter((p) => p.bounds.some((b) => touch(b, at))).map((p) => pictureUrl(p.server, p.layers, tile));
};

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
export function readSurge({ width, height, rgba }: Pixels): Uint8Array {
  if (width !== SQUARE || height !== SQUARE) throw new Error("NOAA's surge picture has the wrong size");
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

/** A square's heights, one byte each. Null: no map reaches here. */
export async function askSurge(source: SurgeSource, tile: Tile, pixels: (url: string) => Promise<Pixels>): Promise<Uint8Array | null> {
  let all: Uint8Array | null = null;
  for (const url of picturesFor(source, tile)) {
    const one = readSurge(await pixels(url));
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
