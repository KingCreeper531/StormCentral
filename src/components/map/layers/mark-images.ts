import type { Map as MlMap } from "maplibre-gl";
import { GLYPHS, type GlyphId } from "@/lib/map-glyphs";
import type { MarkColors } from "@/lib/map-mark-colors";
import { SELECTED_SITE_ICON } from "./sites-style";

/**
 * The marks MapLibre draws from images: report tiles, small report squares, the arrow heads. Painted on a canvas in
 * the theme's colours, each under a name that says what it is, so a layer can ask for exactly the ones it needs.
 */
const RATIO = 2;

/** Room around a report tile for its count badge, and so it's easier to tap: the image is what takes the tap. */
export const TILE_BOX = 38;
const TILE = 21;
/** The badge hangs over the tile's top right corner. */
const BADGE_OFFSET = 10;
/** The small squares further out. */
const SMALL_BOX = 13;
const HEAD_BOX = 26;
const SITE_BOX = 16;

export type TileShape = "square" | "round";
export interface TileSpec {
  shape: TileShape;
  glyph: GlyphId;
  /** "2", "9+" or nothing. */
  count?: string;
  /** Other people confirmed this post: a stronger ring. */
  confirmed?: boolean;
}
export const tileId = (s: TileSpec) => `mark-${s.shape}-${s.glyph}-${s.count ?? ""}${s.confirmed ? "-c" : ""}`;
/** The small square for official reports, from the hazard's colour; hollow for a funnel cloud. */
export const smallSquareId = (color: string, hollow: boolean) => `mark-small-${color}${hollow ? "-h" : ""}`;
export const HEAD_ICON = "storm-arrow-head";
export const TILE_RING: Record<TileShape, string> = { square: "mark-ring-square", round: "mark-ring-round" };

type Draw = (g: CanvasRenderingContext2D) => void;
/** A drawing in CSS pixels, centred on 0,0, as an image twice as dense. */
function paint(size: number, draw: Draw): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * RATIO;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.scale(RATIO, RATIO);
  g.translate(size / 2, size / 2);
  g.lineCap = g.lineJoin = "round";
  draw(g);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

function glyph(g: CanvasRenderingContext2D, id: GlyphId, size: number, color: string, width = 2.3) {
  g.save();
  g.scale(size / 24, size / 24);
  g.translate(-12, -12);
  g.strokeStyle = color;
  g.lineWidth = width;
  for (const d of GLYPHS[id]) g.stroke(new Path2D(d));
  g.restore();
}

function tilePath(g: CanvasRenderingContext2D, shape: TileShape, size: number) {
  g.beginPath();
  if (shape === "round") g.arc(0, 0, size / 2, 0, 2 * Math.PI);
  else g.roundRect(-size / 2, -size / 2, size, size, 4.5 + (size - TILE) / 2);
}

function tile(s: TileSpec, c: MarkColors): Draw {
  return (g) => {
    const official = s.shape === "square";
    // The disc and its rim come out as large as the square: a post is never the heavier mark.
    const size = official ? TILE : TILE - 1;
    // A thin outer rim in the opposite colour, so the tile keeps its edge on light, dark and radar alike.
    tilePath(g, s.shape, size + (official ? 3.4 : s.confirmed ? 5.6 : 4));
    g.fillStyle = official ? c.ink : c.frame;
    g.fill();
    if (!official) {
      tilePath(g, s.shape, size);
      g.fillStyle = c.ink;
      g.fill();
    } else {
      tilePath(g, s.shape, size);
      g.fillStyle = c.frame;
      g.fill();
    }
    glyph(g, s.glyph, size * 0.66, official ? c.ink : c.frame);
    if (!s.count) return;
    g.translate(BADGE_OFFSET, -BADGE_OFFSET);
    const wide = s.count.length > 1 ? 3 : 0;
    g.beginPath();
    g.roundRect(-7.5 - wide, -7.5, 15 + 2 * wide, 15, 7.5);
    g.fillStyle = c.ink;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = c.frame;
    g.stroke();
    g.fillStyle = c.frame;
    g.font = `700 11.5px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText(s.count, 0, 4.1);
  };
}

/** The selected report: a ring around its tile, light inside dark, so it shows on any map. */
function ring(shape: TileShape, c: MarkColors): Draw {
  return (g) => {
    for (const [color, width] of [[c.frame, 5.5], [c.ink, 2.5]] as const) {
      tilePath(g, shape, TILE + 9);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
  };
}

function smallSquare(color: string, hollow: boolean): Draw {
  return (g) => {
    const box = (r: number) => g.fillRect(-r, -r, 2 * r, 2 * r);
    g.fillStyle = "#000000";
    box(5.5);
    g.fillStyle = color;
    box(4.5);
    if (!hollow) return;
    g.fillStyle = "#000000";
    box(2);
  };
}

/** The arrow's tip at the image's centre, pointing north; the map turns it the way the storm goes. */
function head(c: MarkColors): Draw {
  return (g) => {
    for (const [color, width] of [[c.frame, 7], [c.ink, 3.2]] as const) {
      g.beginPath();
      g.moveTo(-7, 8);
      g.lineTo(0, 0);
      g.lineTo(7, 8);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
  };
}

/** The radar site in use: a ring in a ring. */
function siteRing(c: MarkColors): Draw {
  return (g) => {
    for (const [color, r] of [[c.ink, 7], [c.frame, 5.6], [c.ink, 2.9]] as const) {
      g.beginPath();
      g.arc(0, 0, r, 0, 2 * Math.PI);
      g.fillStyle = color;
      g.fill();
    }
  };
}

function put(map: MlMap, id: string, data: ImageData | null) {
  if (!data) return;
  if (map.hasImage(id)) map.updateImage(id, data);
  else map.addImage(id, data, { pixelRatio: RATIO });
}

const drawn = new WeakMap<MlMap, Map<string, string>>();
/** Puts an image on the map unless it's already there in these colours. */
function ensure(map: MlMap, id: string, key: string, size: number, draw: Draw) {
  let have = drawn.get(map);
  if (!have) drawn.set(map, (have = new Map()));
  if (have.get(id) === key && map.hasImage(id)) return;
  put(map, id, paint(size, draw));
  have.set(id, key);
}

const colorKey = (c: MarkColors) => `${c.frame}${c.ink}`;
export const ensureTiles = (map: MlMap, tiles: Iterable<TileSpec>, c: MarkColors) => {
  for (const s of tiles) ensure(map, tileId(s), colorKey(c), TILE_BOX, tile(s, c));
};
export const ensureRing = (map: MlMap, shape: TileShape, c: MarkColors) => ensure(map, TILE_RING[shape], colorKey(c), TILE_BOX, ring(shape, c));
export const ensureSmallSquares = (map: MlMap, squares: Iterable<{ color: string; hollow: boolean }>) => {
  for (const s of squares) ensure(map, smallSquareId(s.color, s.hollow), "", SMALL_BOX, smallSquare(s.color, s.hollow));
};
export const ensureArrowHead = (map: MlMap, c: MarkColors) => ensure(map, HEAD_ICON, colorKey(c), HEAD_BOX, head(c));

export const ensureSiteRing = (map: MlMap, c: MarkColors) => ensure(map, SELECTED_SITE_ICON, colorKey(c), SITE_BOX, siteRing(c));

/** An empty image of a size, for a layer that only keeps the basemap's names from being written there. */
export function ensureBlank(map: MlMap, w: number, h: number): string {
  const id = `blank-${w}x${h}`;
  if (!map.hasImage(id)) map.addImage(id, { width: w, height: h, data: new Uint8Array(w * h * 4) });
  return id;
}
