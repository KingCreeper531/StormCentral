import type { Map as MlMap } from "maplibre-gl";
import { GLYPHS, type GlyphId } from "@/lib/map-glyphs";
import { wordColors, type MapLook, type MarkColors } from "@/lib/map-mark-colors";
import { triangle, TVS_BADGES, TVS_PALE, TVS_PINK, TVS_SHAPE, TVS_SMALL, type TvsKind } from "@/lib/tvs-marks";
import { SELECTED_SITE_ICON } from "./sites-style";

/**
 * The marks MapLibre draws from images: report tiles, small report squares, the arrow heads, the rotation triangles. Painted on a canvas in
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
type Box = number | { w: number; h: number };
/** A drawing in CSS pixels, centred on 0,0, as an image twice as dense. */
function paint(size: Box, draw: Draw): ImageData | null {
  const { w, h } = typeof size === "number" ? { w: size, h: size } : size;
  const canvas = document.createElement("canvas");
  canvas.width = w * RATIO;
  canvas.height = h * RATIO;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.scale(RATIO, RATIO);
  g.translate(w / 2, h / 2);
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
    if (s.count) badge(g, s.count, BADGE_OFFSET, -BADGE_OFFSET, c);
  };
}

const appFont = () => getComputedStyle(document.body).fontFamily || "sans-serif";
/** Part of the key of a picture with letters: painted again once the app's own have come. */
const fontKey = () => `${appFont()}${document.fonts?.check(`700 12px ${appFont()}`) ?? ""}`;

/** How many a mark stands for, over its corner. */
function badge(g: CanvasRenderingContext2D, count: string, x: number, y: number, c: MarkColors) {
  g.save();
  g.translate(x, y);
  const wide = count.length > 1 ? 3 : 0;
  g.beginPath();
  g.roundRect(-7.5 - wide, -7.5, 15 + 2 * wide, 15, 7.5);
  g.fillStyle = c.ink;
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = c.frame;
  g.stroke();
  g.fillStyle = c.frame;
  g.font = `700 11.5px ${appFont()}`;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillText(count, 0, 4.1);
  g.restore();
}

function trianglePath(g: CanvasRenderingContext2D, w: number, h: number) {
  const [a, b, tip] = triangle(w, h);
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.lineTo(tip.x, tip.y);
  g.closePath();
}

/**
 * The rotation triangle: filled for a TVS, open for an ETVS, so the shape alone tells them apart. A dark line and a
 * light one around it keep it apart from pink hail cores, white ones and any map. Also drawn on air, larger
 * (components/broadcast/air-marks-control). `g` is centred on the triangle's middle. `pale`: smaller too (lib/tvs-rule).
 */
export function paintTvs(g: CanvasRenderingContext2D, kind: TvsKind, c: Pick<MarkColors, "frame" | "ink">, scale = 1, pale = false) {
  const { w, h, dark, light, ring } = TVS_SHAPE;
  g.save();
  if (pale) scale *= TVS_SMALL;
  g.scale(scale, scale);
  g.lineJoin = "round";
  for (const [color, out] of [[c.ink, light], [c.frame, dark]] as const) {
    trianglePath(g, w, h);
    g.lineWidth = 2 * out;
    g.strokeStyle = color;
    g.stroke();
  }
  g.fillStyle = kind === "TVS" ? (pale ? TVS_PALE : TVS_PINK) : c.ink;
  g.fill();
  if (kind === "ETVS") {
    // The ring lies inside the edge, so both kinds are the same size.
    trianglePath(g, w - ring * 1.2, h - ring);
    g.lineWidth = ring;
    g.strokeStyle = TVS_PINK;
    g.lineJoin = "miter";
    g.stroke();
  }
  g.restore();
}

/** `count` "" for one alone; `side`: where its number stands (TVS_BADGES). */
export interface TvsLook {
  tvs: TvsKind;
  count: string;
  side: number;
  pale?: boolean;
}
/** The triangle with its number, where it stands for more than one (`side`: which of TVS_BADGES). */
export function paintTvsMark(g: CanvasRenderingContext2D, { tvs, count, side, pale }: TvsLook, c: MarkColors) {
  paintTvs(g, tvs, c, 1, pale);
  const { x, y } = TVS_BADGES[side]!;
  if (count) badge(g, count, x, y, c);
}

/** The selected triangle's ring, light inside dark like a report's. */
function tvsRing(c: MarkColors): Draw {
  return (g) => {
    for (const [color, width] of [[c.frame, 5.5], [c.ink, 2.5]] as const) {
      trianglePath(g, TVS_SHAPE.w + 20, TVS_SHAPE.h + 17.5);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
  };
}

const WORD_PX = 12.5;
const WORD_HALO = 2.2;
/** "TVS" beside its triangle, in the app's own bold letters: the basemap's font may be missing. */
function tvsWord(kind: TvsKind, look: MapLook, c: MarkColors): Draw {
  const { text, halo } = wordColors(look, c);
  return (g) => {
    g.font = `700 ${WORD_PX}px ${appFont()}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.lineWidth = 2 * WORD_HALO;
    g.strokeStyle = halo;
    g.strokeText(kind, 0, WORD_PX * 0.36);
    g.fillStyle = text;
    g.fillText(kind, 0, WORD_PX * 0.36);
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

/** The triangle's image, with room around it so it's easier to tap and for its number: its middle is the triangle's. */
export const TVS_BOX = { one: 32, more: 44 } as const;
export const tvsIcon = (s: TvsLook) => `mark-${s.tvs}-${s.count}${s.count && `-${s.side}`}${s.pale ? "-pale" : ""}`;
export const tvsWordIcon = (kind: TvsKind) => `mark-word-${kind}`;
export const TVS_RING = "mark-ring-tvs";
const WORD_BOX: Record<TvsKind, { w: number; h: number }> = { TVS: { w: 32, h: 18 }, ETVS: { w: 40, h: 18 } };

function put(map: MlMap, id: string, data: ImageData | null) {
  if (!data) return;
  if (map.hasImage(id)) map.updateImage(id, data);
  else map.addImage(id, data, { pixelRatio: RATIO });
}

const drawn = new WeakMap<MlMap, Map<string, string>>();
/** Puts an image on the map unless it's already there in these colours. */
function ensure(map: MlMap, id: string, key: string, size: Box, draw: Draw) {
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

/** The rotation triangles, their words in the map's colours, and the selected one's ring. */
export const ensureTvs = (map: MlMap, icons: Iterable<TvsLook>, look: MapLook, c: MarkColors) => {
  for (const s of icons) ensure(map, tvsIcon(s), s.count ? colorKey(c) + fontKey() : colorKey(c), s.count ? TVS_BOX.more : TVS_BOX.one, (g) => paintTvsMark(g, s, c));
  for (const kind of ["TVS", "ETVS"] as const) ensure(map, tvsWordIcon(kind), `${colorKey(c)}${look}${fontKey()}`, WORD_BOX[kind], tvsWord(kind, look, c));
  ensure(map, TVS_RING, colorKey(c), 58, tvsRing(c));
};

export const ensureSiteRing = (map: MlMap, c: MarkColors) => ensure(map, SELECTED_SITE_ICON, colorKey(c), SITE_BOX, siteRing(c));

/** An empty image of a size, for a layer that only keeps the basemap's names from being written there. */
export function ensureBlank(map: MlMap, w: number, h: number): string {
  const id = `blank-${w}x${h}`;
  if (!map.hasImage(id)) map.addImage(id, { width: w, height: h, data: new Uint8Array(w * h * 4) });
  return id;
}
