import type { ElevationTiles, Pixels } from "@/lib/map/elevation-tiles";
import { GROUND_MAX_ZOOM, OwnGround, quarter } from "@/lib/map/own-ground";

/** The zoom the free tiles end at. */
const FREE_MAX_ZOOM = GROUND_MAX_ZOOM - 1;

/** Our own heights of the US, with the browser's own ways to fetch and unpack. The address is handed in: imported here too, it would become a file of its own that every page starts with. */
let ground: OwnGround | null = null;
const open = (base: string) =>
  new OwnGround({
    base,
    fetch: (url, init) => fetch(url, init),
    unzip: async (data) => new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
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
  return quarter(px, Math.sqrt(px.length / 4), x & 1, y & 1);
}
