/**
 * Whether rain, a warning or a report is in the picture. The buildings in 3D ask it (./buildings-3d): solid ones on
 * terrain would hide it. It looks at what the map has: areas and lines the way a tap finds them, pictures by their own
 * pixels. Whatever it can't look into counts as weather.
 */
import type { Map as MlMap } from "maplibre-gl";
import { SLOTS } from "./dress";

/** Thin lines and signs of the map itself, which come after the basemap too. */
const NOT_WEATHER = /^(slot-|street-|sign-|own-|early-|place-name-room|buildings-3d|satellite-map|sharp-ground|terrain-|county-lines)/;
const DRAWN = new Set(["fill", "line", "circle", "symbol", "heatmap"]);
/** A tile of the radar is as wide as a state, and the picture shows a few streets of it: it's kept as so many squares a side, wet or dry. */
const SQUARES = 64;

interface Layer {
  id: string;
  type: string;
  source?: string;
}

/** What could be weather, of all the map has from the ground up: everything of ours over the basemap. */
export function weatherLayers(layers: readonly Layer[], basemap: ReadonlySet<string>): Layer[] {
  return layers.slice(layers.findIndex((l) => l.id === SLOTS.base) + 1).filter((l) => !basemap.has(l.id) && !NOT_WEATHER.test(l.id) && l.type !== "background");
}

/** The few parts of a tile this reads. */
interface PictureTile {
  texture?: { texture: WebGLTexture; size: [number, number] } | null;
  tileID: { wrap: number; canonical: { x: number; y: number; z: number } };
}
interface PictureTiles {
  getRenderableIds: () => string[];
  getTileByID: (id: string) => PictureTile | undefined;
}
/** Each tile is looked at one time. Not by its texture: MapLibre uses those again for other tiles. */
const wetTiles = new WeakMap<PictureTile, Uint8Array>();

/** Which of a tile's squares have anything painted on them, from the northwest on. */
export function wetSquares(px: Uint8Array, w: number, h: number): Uint8Array {
  const squares = new Uint8Array(SQUARES * SQUARES);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]! > 24) squares[Math.floor((y * SQUARES) / h) * SQUARES + Math.floor((x * SQUARES) / w)] = 1;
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

/** Null: it can't be read. */
function squaresOf(gl: WebGL2RenderingContext, tile: PictureTile): Uint8Array | null {
  const known = wetTiles.get(tile);
  if (known) return known;
  const { texture, size: [w, h] } = tile.texture!;
  const before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  let squares: Uint8Array | null = null;
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    squares = wetSquares(px, w, h);
    wetTiles.set(tile, squares);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, before);
  gl.deleteFramebuffer(frame);
  return squares;
}

/** Areas, lines and signs only: quick enough to ask while the map moves. */
export function drawnInView(map: MlMap, layers: readonly Layer[]): boolean {
  const ids = layers.filter((l) => DRAWN.has(l.type)).map((l) => l.id);
  return ids.length > 0 && map.queryRenderedFeatures({ layers: ids }).length > 0;
}

export type Rain = "none" | "some" | "over";
/** Rain lies over the place from this share of it on. */
const OVER = 0.5;
/** The place is as much around the middle of the picture as fits on the screen without a tilt; toward the horizon it goes on for this many times as much. */
const FAR = 3;

/**
 * Rain on any of the loop's pictures, also on those between two looks at the bar: or it would change with every scan.
 * "some": in sight. "over": over most of the place itself. A shower at the horizon is neither.
 */
export function rainInView(map: MlMap, layers: readonly Layer[]): Rain {
  const gl = map.getCanvas().getContext("webgl2");
  const { lng, lat } = map.getCenter();
  const { clientWidth, clientHeight } = map.getContainer();
  // MapLibre's world is 512 pixels wide at zoom 0.
  const half = Math.max(clientWidth, clientHeight) / 2 / (512 * 2 ** map.getZoom());
  const around = (r: number): WorldBox => [lonPart(lng) - r, latPart(lat) - r, lonPart(lng) + r, latPart(lat) + r];
  let found: Rain = "none";
  for (const l of layers) {
    if (DRAWN.has(l.type) || map.getLayoutProperty(l.id, "visibility") === "none") continue;
    const tiles = l.type === "raster" && l.source ? (map.style.tileManagers[l.source] as unknown as PictureTiles | undefined) : undefined;
    if (!gl || !tiles) {
      found = "some";
      continue;
    }
    const near = { wet: 0, all: 0 };
    for (const id of tiles.getRenderableIds()) {
      const tile = tiles.getTileByID(id);
      if (!tile?.texture) continue;
      const squares = squaresOf(gl, tile);
      if (!squares || wetIn(squares, tile.tileID, around(half * FAR)).wet) found = "some";
      if (!squares) continue;
      const here = wetIn(squares, tile.tileID, around(half));
      near.wet += here.wet;
      near.all += here.all;
    }
    if (near.wet && near.wet >= near.all * OVER) return "over";
  }
  return found;
}
