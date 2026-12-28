import type { Map as MlMap } from "maplibre-gl";
import type { ElevationTiles, Pixels } from "@/lib/map/elevation-tiles";
import { GroundFirst, part } from "@/lib/map/ground-first";
import { GROUND_MAX_ZOOM, OwnGround } from "@/lib/map/own-ground";

/** The zoom the free tiles end at. */
const FREE_MAX_ZOOM = GROUND_MAX_ZOOM - 1;
const NOTE_KEY = "stormcentral:own-ground-note";

/** Our own heights of the US, with the browser's own ways to fetch and unpack. The address is handed in: imported here too, it would become a file of its own that every page starts with. */
let ground: OwnGround | null = null;
const open = (base: string) =>
  new OwnGround({
    base,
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

/** The heights of a tile from our own ground, cleaned already; null where the free tile is the one to ask for. */
export async function ownHeights(base: string, z: number, x: number, y: number, signal: AbortSignal, read: (picture: Blob) => Promise<Pixels>, tiles: ElevationTiles): Promise<Pixels | null> {
  const own = await (ground ??= open(base)).tile(z, x, y, signal);
  if (own instanceof Uint8Array) {
    const px = await read(new Blob([own as BlobPart], { type: "image/webp" })).catch(() => null);
    if (px) return px;
  }
  // The free tiles are asked for up to the zoom before: closer in, outside the US and on flat ground, that one is drawn larger.
  if (z <= FREE_MAX_ZOOM) return null;
  const px = await tiles.get(`${z - 1}/${x >> 1}/${y >> 1}`, signal);
  return part(px, Math.sqrt(px.length / 4), 1, x, y);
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
export function heightsNow(places: Places, tag: string, key: string, signal: AbortSignal, tiles: ElevationTiles): Promise<Pixels> {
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
      map.off("remove", forget);
      places.delete(tag);
      heard.delete(tag);
      first?.drop(tag);
    };
    const rest = () => (mine() ? first!.rest(tag, (k) => inView(map, k)) : forget());
    map.on("moveend", rest);
    map.on("remove", forget);
  }
  return first.get(tag, key, signal);
}
