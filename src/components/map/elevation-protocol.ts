import { addProtocol } from "maplibre-gl";
import { slowConnection } from "@/lib/connection";
import { cleanElevation } from "@/lib/map/elevation";
import { ElevationTiles, type Pixels } from "@/lib/map/elevation-tiles";
import { TERRAIN_SOURCE } from "@/lib/map/style";
import { OWN_MAP_URL, ownGroundOn } from "@/lib/own-map/switch";

/** The terrain shading (basemap-style), its layer and its source. */
export const HILLSHADE = "terrain-shade";
export const DEM_SHADE = "terrain-dem-shade";

const SCHEME = "elevation";
const SIZE = TERRAIN_SOURCE.tileSize;
/** Heights are colours here: nothing may touch them on the way. */
const EXACT = { colorSpaceConversion: "none", premultiplyAlpha: "none" } as const;

let canvas: OffscreenCanvasRenderingContext2D | null = null;
/** Undefined until tried. Some browsers can't draw off screen, or (to stop tracking) change what is read back from a canvas: a height read wrong is worse than the sea floor. */
let exact: boolean | undefined;
function readsExactly(): boolean {
  if (exact === undefined) {
    exact = false;
    try {
      canvas = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true });
      if (canvas) {
        const wrote = new ImageData(16, 16);
        for (let i = 0; i < wrote.data.length; i++) wrote.data[i] = i % 4 === 3 ? 255 : (i * 37) % 256;
        canvas.putImageData(wrote, 0, 0);
        const read = canvas.getImageData(0, 0, 16, 16).data;
        exact = wrote.data.every((v, i) => v === read[i]);
      }
    } catch {
      // As the tiles come, then.
    }
  }
  return exact;
}

async function heights(picture: Blob): Promise<Pixels> {
  const image = await createImageBitmap(picture, EXACT);
  if (image.width !== SIZE || image.height !== SIZE) throw new Error("Not a tile of heights");
  canvas!.drawImage(image, 0, 0);
  image.close();
  return canvas!.getImageData(0, 0, SIZE, SIZE).data as Pixels;
}

async function load(key: string, signal: AbortSignal): Promise<Pixels> {
  const [z, x, y] = key.split("/").map(Number) as [number, number, number];
  // Its code comes with the first tile.
  const own = ownGroundOn() && (await (await import("./own-ground-code").catch(() => null))?.ownHeights(OWN_MAP_URL, z, x, y, signal, heights, tiles!));
  if (own) return own;
  const res = await fetch(TERRAIN_SOURCE.tiles[0].replace("{z}/{x}/{y}", key), { signal });
  if (!res.ok) throw new Error(`Elevation tile ${key}: ${res.status}`);
  const px = await heights(await res.blob());
  cleanElevation(px, SIZE, { z, x, y });
  return px;
}

/** 256 KB each: 24 MB at most, half of that on a small phone. */
const keep = () => (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? 48 : 96);
let tiles: ElevationTiles | null = null;

/** Our own heights of the US (lib/map/own-ground) and the free elevation tiles for MapLibre, without the sea floor and the wild values (lib/map/elevation). */
export function elevationSource() {
  // On a slow line, or for someone saving data, a zoom coarser: a third of the data, a little softer.
  const source = { ...TERRAIN_SOURCE, tileSize: slowConnection() ? SIZE * 2 : SIZE };
  if (!readsExactly()) return { ...source, tiles: [...TERRAIN_SOURCE.tiles] };
  tiles ??= new ElevationTiles(load, keep());
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol(SCHEME, async ({ url }, { signal }) => {
    const px = await tiles!.get(url.slice(`${SCHEME}://`.length), signal);
    // A new picture each time: MapLibre hands it on to its worker.
    return { data: await createImageBitmap(new ImageData(px, SIZE, SIZE), EXACT) };
  });
  return { ...source, tiles: [`${SCHEME}://{z}/{x}/{y}`], ...(ownGroundOn() && { maxzoom: TERRAIN_SOURCE.maxzoom + 1 }) };
}
