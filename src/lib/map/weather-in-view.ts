/**
 * Whether rain, a warning or a report is in the picture. The buildings in 3D ask it (./buildings-3d): solid ones on
 * terrain would hide it. It looks at what the map has: areas and lines the way a tap finds them, pictures by their own
 * pixels. Whatever it can't look into counts as weather.
 */
import type { Map as MlMap } from "maplibre-gl";
import { BUILDINGS_FROM } from "./buildings-3d";
import { SLOTS } from "./dress";
import { groundBox } from "./ground-in-view";

/** Thin lines and signs of the map itself, which come after the basemap too, and what the living map lays around the radar. */
const NOT_WEATHER = /^(slot-|street-|sign-|own-|early-|place-name-room|buildings-3d|living-|satmap|terrain-|county-lines)/;
const DRAWN = new Set(["fill", "line", "circle", "symbol", "heatmap"]);
/** Signs stand over the buildings and are never hidden. Only these say that there is weather: a webcam or an airport doesn't. */
const SIGNS = new Set(["circle", "symbol"]);
const WEATHER_SIGNS = /^(warnings|storm-(?!chasers)|spotter-reports|tvs|tropical|lightning|pro-tds|air-)/;
/** From this much of its color on (of 255) a pixel is seen. */
const SEEN = 24;
/** A tile of the radar is as wide as a state, and the picture shows a few streets of it: it's kept as so many squares a side, wet or dry. */
const SQUARES = 64;

interface Layer {
  id: string;
  type: string;
  source?: string;
}

/** What could be weather, of all the map has from the ground up: everything of ours over the basemap. */
export function weatherLayers(layers: readonly Layer[], basemap: ReadonlySet<string>): Layer[] {
  return layers.slice(layers.findIndex((l) => l.id === SLOTS.base) + 1).filter((l) => !basemap.has(l.id) && !NOT_WEATHER.test(l.id) && l.type !== "background" && (!SIGNS.has(l.type) || WEATHER_SIGNS.test(l.source ?? "")));
}

/**
 * The few inner parts of MapLibre this reads. Where an update has renamed one (the test beside this says so), nobody can
 * tell what's on a picture, and it counts as rain.
 */
interface PictureTile {
  state: string;
  /** When it was loaded, the last time. */
  timeAdded?: number;
  texture?: { texture: WebGLTexture; size: [number, number] } | null;
  tileID: { wrap: number; canonical: { x: number; y: number; z: number } };
}
interface PictureTiles {
  getRenderableIds: () => string[];
  getTileByID: (id: string) => PictureTile | undefined;
}
/** Each tile is looked at one time after it was loaded. Not by its texture: MapLibre uses those again for other tiles. */
interface Wet {
  squares: Uint8Array;
  painted: Painted;
  loaded: number | undefined;
}
const wetTiles = new WeakMap<PictureTile, Wet>();
const knownOf = (tile: PictureTile): Wet | null => {
  const known = wetTiles.get(tile);
  return known && known.loaded === tile.timeAdded ? known : null;
};

/** Every pixel of a tile that has any color, a bit each. */
export interface Painted {
  bits: Uint8Array;
  w: number;
  h: number;
}
export function paintedOf(px: Uint8Array, w: number, h: number): Painted {
  const bits = new Uint8Array(Math.ceil((w * h) / 8));
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3]! > SEEN) bits[i >> 3]! |= 1 << (i & 7);
  return { bits, w, h };
}

/**
 * Which of a tile's squares have rain on them, from the northwest on. A pixel counts as part of a patch of three by three:
 * a radar shows stray dots on a dry day too (up to 132 of a tile's 65,536 pixels around Chicago), and nearly every day
 * had one in view. What lies past the tile's edge counts as rain, as nobody sees it here.
 */
export function wetSquares(px: Uint8Array, w: number, h: number): Uint8Array {
  const squares = new Uint8Array(SQUARES * SQUARES);
  // With a border around it, which counts as painted. Plain loops: this runs while the map moves.
  const across = w + 2;
  const on = new Uint8Array(across * (h + 2)).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[(y + 1) * across + x + 1] = px[(y * w + x) * 4 + 3]! > SEEN ? 1 : 0;
  // Painted, and its neighbors in the row too.
  const three = new Uint8Array(on.length);
  for (let i = 1; i < on.length - 1; i++) three[i] = on[i - 1]! & on[i]! & on[i + 1]!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y + 1) * across + x + 1;
      if (!(three[i - across]! & three[i]! & three[i + across]!)) continue;
      const [top, bottom] = [Math.max(0, y - 1), Math.min(h - 1, y + 1)];
      const [left, right] = [Math.max(0, x - 1), Math.min(w - 1, x + 1)];
      for (const j of [top, bottom]) for (const k of [left, right]) squares[Math.floor((j * SQUARES) / h) * SQUARES + Math.floor((k * SQUARES) / w)] = 1;
    }
  return squares;
}

/** West, north, east, south as parts of the world's width, 0 to 1 in the first world. */
export type WorldBox = [west: number, north: number, east: number, south: number];
const lonPart = (lon: number) => (lon + 180) / 360;
const latPart = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;

/** How many of a tile's squares are in the box, and how many of those are wet. */
export function wetIn(squares: Uint8Array, { wrap, canonical: { x, y, z } }: PictureTile["tileID"], [west, north, east, south]: WorldBox): { wet: number; all: number } {
  const n = 2 ** z;
  const on = (part: number, tile: number) => Math.floor((part * n - tile) * SQUARES);
  const [x0, x1] = [Math.max(0, on(west - wrap, x)), Math.min(SQUARES - 1, on(east - wrap, x))];
  const [y0, y1] = [Math.max(0, on(north, y)), Math.min(SQUARES - 1, on(south, y))];
  let wet = 0;
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) wet += squares[j * SQUARES + i]!;
  return { wet, all: Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1) };
}

/** Whether any pixel of a tile is painted in the box, or so near to it that its color runs into it. */
export function paintedIn({ bits, w, h }: Painted, { wrap, canonical: { x, y, z } }: PictureTile["tileID"], [west, north, east, south]: WorldBox): boolean {
  const n = 2 ** z;
  const on = (part: number, tile: number, wide: number, more: number) => Math.min(wide - 1, Math.max(0, Math.floor((part * n - tile) * wide + more)));
  if ((east - wrap) * n < x || (west - wrap) * n > x + 1 || south * n < y || north * n > y + 1) return false;
  const [x0, x1, y0, y1] = [on(west - wrap, x, w, -0.5), on(east - wrap, x, w, 0.5), on(north, y, h, -0.5), on(south, y, h, 0.5)];
  for (let j = y0; j <= y1; j++) for (let i = j * w + x0; i <= j * w + x1; i++) if (bits[i >> 3]! & (1 << (i & 7))) return true;
  return false;
}

/** Null: it can't be read. */
function wetOf(gl: WebGL2RenderingContext, tile: PictureTile): Wet | null {
  const known = knownOf(tile);
  if (known) return known;
  const { texture, size: [w, h] } = tile.texture!;
  const before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  let wet: Wet | null = null;
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    wet = { squares: wetSquares(px, w, h), painted: paintedOf(px, w, h), loaded: tile.timeAdded };
    wetTiles.set(tile, wet);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, before);
  gl.deleteFramebuffer(frame);
  return wet;
}

/** Areas, lines and signs only: quick enough to ask while the map moves. */
export function drawnInView(map: MlMap, layers: readonly Layer[]): boolean {
  const ids = layers.filter((l) => DRAWN.has(l.type)).map((l) => l.id);
  return ids.length > 0 && map.queryRenderedFeatures(groundBox(map), { layers: ids }).length > 0;
}

export type Rain = "none" | "dots" | "some" | "over";
/** The loop's pictures (lib/radar/layer-manager): all of them are on the map, and all but one are at 0. */
const LOOP_PICTURE = /^radar-lyr-/;
/** So many new pictures of rain are looked at each time while the map moves: each makes the graphics chip wait. */
const MOVING_READS = 2;
/** Rain lies over the place from this share of it on. */
const OVER = 0.5;
/** Close in, single pixels are looked for so many times as far as the place reaches: about what a tilted map shows of them. */
const DOTS_WITHIN = 3;

/** Whether a tile's picture is there to be read: not while it loads, nor where there was none. Null: the parts have other names now. */
function readable(tile: PictureTile): boolean | null {
  if (typeof tile.state !== "string" || !tile.tileID?.canonical) return null;
  if (tile.texture) return !!tile.texture.texture && Array.isArray(tile.texture.size) ? true : null;
  // Loaded, and no picture under that name.
  return tile.state === "loaded" ? null : false;
}

/**
 * While the loop `plays`: rain on any of its pictures, or it would change with every scan. While it stands only the one
 * that is seen counts, not what is forecast for an hour nobody has gone to.
 * "dots": close in, single pixels of it. Where one looks at houses the scan's own pixel fills a quarter of the picture, and a
 * small shower is no patch (wetSquares). "some": in sight. "over": over most of the place itself, as much around the middle of the picture as fits on the
 * screen without a tilt. `reads`: so many new pictures may be looked at now, each takes a moment; the others wait for the next time.
 */
export function rainInView(map: MlMap, layers: readonly Layer[], reads = Infinity, plays = true): Rain {
  const gl = map.getCanvas().getContext("webgl2");
  const { lng, lat } = map.getCenter();
  const { clientWidth, clientHeight } = map.getContainer();
  // MapLibre's world is 512 pixels wide at zoom 0.
  const half = Math.max(clientWidth, clientHeight) / 2 / (512 * 2 ** map.getZoom());
  const place: WorldBox = [lonPart(lng) - half, latPart(lat) - half, lonPart(lng) + half, latPart(lat) + half];
  const b = map.getBounds();
  const sight: WorldBox = [lonPart(b.getWest()), latPart(b.getNorth()), lonPart(b.getEast()), latPart(b.getSouth())];
  const near = half * DOTS_WITHIN;
  const close: WorldBox | null = map.getZoom() < BUILDINGS_FROM ? null : [Math.max(sight[0], lonPart(lng) - near), Math.max(sight[1], latPart(lat) - near), Math.min(sight[2], lonPart(lng) + near), Math.min(sight[3], latPart(lat) + near)];
  let left = reads;
  let found: Rain = "none";
  for (const l of layers) {
    if (DRAWN.has(l.type) || map.getLayoutProperty(l.id, "visibility") === "none") continue;
    if (!plays && LOOP_PICTURE.test(l.id) && map.getPaintProperty(l.id, "raster-opacity") === 0) continue;
    const tiles = l.type === "raster" && l.source ? (map.style.tileManagers?.[l.source] as unknown as PictureTiles | undefined) : undefined;
    if (!gl || typeof tiles?.getRenderableIds !== "function" || typeof tiles.getTileByID !== "function") {
      found = "some";
      continue;
    }
    const all = { wet: 0, all: 0, painted: !close };
    for (const id of tiles.getRenderableIds()) {
      const tile = tiles.getTileByID(id);
      const there = tile ? readable(tile) : null;
      if (there === false || (there && !knownOf(tile!) && left-- <= 0)) continue;
      const wet = there ? wetOf(gl, tile!) : null;
      if (!wet) {
        found = "some";
        continue;
      }
      if (wetIn(wet.squares, tile!.tileID, sight).wet) found = "some";
      else if (found === "none" && close && paintedIn(wet.painted, tile!.tileID, close)) found = "dots";
      const here = wetIn(wet.squares, tile!.tileID, place);
      all.wet += here.wet;
      all.all += here.all;
      all.painted ||= paintedIn(wet.painted, tile!.tileID, place);
    }
    // Close in one square is wider than the place: a shower beside it isn't over it.
    if (all.painted && all.wet && all.wet >= all.all * OVER) return "over";
  }
  return found;
}

export interface InView {
  /** Rain, be it a single pixel close in, a warning, a watch, a storm's outline or a report: no light and no shadow stands beside it. */
  any: boolean;
  /** The buildings give way to it: on terrain to all of that but single pixels, on flat ground only to rain over the place itself. */
  weather: boolean;
}
/** `moves`: only quick looks, and what they don't find may be there all the same. `plays`: as for rainInView. */
export function weatherInView(map: MlMap, layers: readonly Layer[], terrain: boolean, moves: boolean, plays = true): InView {
  // Before any rain: whatever the radar has, nobody's warning is hidden behind a house.
  if (drawnInView(map, layers)) return { any: true, weather: terrain || (!moves && rainInView(map, layers, Infinity, plays) === "over") };
  const rain = rainInView(map, layers, moves ? MOVING_READS : Infinity, plays);
  return { any: rain !== "none", weather: terrain ? rain === "some" || rain === "over" : rain === "over" };
}
