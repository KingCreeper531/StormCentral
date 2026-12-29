import type { Map as MlMap } from "maplibre-gl";
import { cleanElevation } from "@/lib/map/elevation";
import { ElevationTiles, type Pixels } from "@/lib/map/elevation-tiles";
import { GroundFirst, part } from "@/lib/map/ground-first";
import { DEM_3D } from "@/lib/map/ground-source";
import { GROUND_MAX_ZOOM, OwnGround } from "@/lib/map/own-ground";
import { TERRAIN_SOURCE } from "@/lib/map/style";
import { OWN_MAP_URL, ownGroundOn } from "@/lib/own-map/switch";
import { EXACT, freeTile } from "./elevation-protocol";

const SIZE = TERRAIN_SOURCE.tileSize;

/** The zoom the free tiles end at. */
const FREE_MAX_ZOOM = GROUND_MAX_ZOOM - 1;
const NOTE_KEY = "stormcentral:own-ground-note";

/** Our own heights of the US, with the browser's own ways to fetch and unpack. */
let ground: OwnGround | null = null;
const open = () =>
  new OwnGround({
    base: OWN_MAP_URL,
    fetch: (url, init) => fetch(url, init),
    unzip: async (data) => new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
    kept: {
      read: () => localStorage.getItem(NOTE_KEY),
      write: (text) => {
        try {
          localStorage.setItem(NOTE_KEY, text);
        } catch {
          // Full or blocked: it's asked for again next time.
        }
      },
    },
  });

async function heights(picture: Blob, canvas: OffscreenCanvasRenderingContext2D): Promise<Pixels> {
  const image = await createImageBitmap(picture, EXACT);
  if (image.width !== SIZE || image.height !== SIZE) throw new Error("Not a tile of heights");
  canvas.drawImage(image, 0, 0);
  image.close();
  return canvas.getImageData(0, 0, SIZE, SIZE).data as Pixels;
}

/** A tile's heights: our own, cleaned already, or the free source's. */
async function load(key: string, signal: AbortSignal, tiles: ElevationTiles, canvas: OffscreenCanvasRenderingContext2D): Promise<Pixels> {
  const [z, x, y] = key.split("/").map(Number) as [number, number, number];
  if (ownGroundOn()) {
    const own = await (ground ??= open()).tile(z, x, y, signal);
    if (own instanceof Uint8Array) {
      const px = await heights(new Blob([own as BlobPart], { type: "image/webp" }), canvas).catch(() => null);
      if (px) return px;
    }
    // The free tiles are asked for up to the zoom before: closer in, outside the US and on flat ground, that one is drawn larger.
    if (z > FREE_MAX_ZOOM) return part(await tiles.get(`${z - 1}/${x >> 1}/${y >> 1}`, signal), SIZE, 1, x, y);
  }
  const res = await fetch(freeTile(key), { signal });
  if (!res.ok) throw new Error(`Elevation tile ${key}: ${res.status}`);
  const px = await heights(await res.blob(), canvas);
  cleanElevation(px, SIZE, { z, x, y });
  return px;
}

/** 256 KB each: 24 MB at most, half of that on a small phone. */
const keep = () => (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? 48 : 96);
let tiles: ElevationTiles | null = null;

/**
 * The ground's tiles that are on their way. MapLibre asks for the shading's first, more than twice as many, and a phone
 * that draws slowly takes in a few a second: the ground stood behind all of them. So the shading's wait, but not longer than this (ms).
 */
let bends: Promise<unknown>[] = [];
const STEP_ASIDE_MS = 1500;
async function afterGround(px: Pixels): Promise<Pixels> {
  if (bends.length) await Promise.race([Promise.allSettled(bends), new Promise((r) => setTimeout(r, STEP_ASIDE_MS))]);
  return px;
}

/** A tile for a source, ready for MapLibre. A new picture each time: it's handed on to a worker. `canvas`: one that gives back what was drawn, to the last bit. */
export async function picture(places: Places, tag: string, key: string, signal: AbortSignal, canvas: OffscreenCanvasRenderingContext2D): Promise<ImageBitmap> {
  const all: ElevationTiles = (tiles ??= new ElevationTiles((k, s) => load(k, s, all, canvas), keep()));
  const px = ownGroundOn() ? heightsNow(places, tag, key, signal, all) : all.get(key, signal);
  const drawn = (p: Pixels) => createImageBitmap(new ImageData(p, SIZE, SIZE), EXACT);
  if (places.get(tag)?.source !== DEM_3D) return drawn(await afterGround(await px));
  const mine = px.then(drawn);
  bends.push(mine);
  try {
    return await mine;
  } finally {
    bends = bends.filter((b) => b !== mine);
  }
}

/** Which source of which map asks. */
export interface Place {
  map: MlMap;
  source: string;
}
export type Places = Map<string, Place>;
/** Those whose map is listened to. */
const heard = new Set<string>();
let first: GroundFirst | null = null;

/** A tile that has any part in what the map shows. */
function inView(map: MlMap, key: string): boolean {
  const [z, x, y] = key.split("/").map(Number) as [number, number, number];
  const n = 2 ** z;
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  const b = map.getBounds();
  return (x / n) * 360 - 180 < b.getEast() && ((x + 1) / n) * 360 - 180 > b.getWest() && lat(y + 1) < b.getNorth() && lat(y) > b.getSouth();
}

/** The heights of a tile, coarse ones first where it takes its time (lib/map/ground-first). `tag`: this source's name in its tiles' address and in `places`, which forgets it when it's gone. */
function heightsNow(places: Places, tag: string, key: string, signal: AbortSignal, tiles: ElevationTiles): Promise<Pixels> {
  first ??= new GroundFirst({
    tiles,
    again: (tag, keys) => {
      const p = places.get(tag);
      // Painting the ground anew mustn't fall into a movement.
      if (p?.map.getSource(p.source) && !p.map.isMoving())
        p.map.refreshTiles(
          p.source,
          keys.map((k) => {
            const [z, x, y] = k.split("/").map(Number) as [number, number, number];
            return { z, x, y };
          }),
        );
    },
  });
  const place = places.get(tag);
  if (place && !heard.has(tag)) {
    heard.add(tag);
    const { map, source } = place;
    const mine = () => (map.getSource(source) as { tiles?: string[] } | undefined)?.tiles?.[0]?.includes(`//${tag}/`);
    const forget = () => {
      map.off("moveend", rest);
      map.off("idle", idle);
      map.off("remove", forget);
      places.delete(tag);
      heard.delete(tag);
      first?.drop(tag);
    };
    const rest = () => (mine() ? first!.rest(tag, (k) => inView(map, k)) : forget());
    const idle = () => first!.idle(tag);
    map.on("moveend", rest);
    map.on("idle", idle);
    map.on("remove", forget);
  }
  return first.get(tag, key, signal);
}
