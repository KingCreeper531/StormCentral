import { addProtocol, type Map as MlMap } from "maplibre-gl";
import { slowConnection } from "@/lib/connection";
import { cleanElevation } from "@/lib/map/elevation";
import { ElevationTiles, type Pixels } from "@/lib/map/elevation-tiles";
import { TERRAIN_SOURCE } from "@/lib/map/style";
import { OWN_MAP_URL, ownGroundOn } from "@/lib/own-map/switch";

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
  const own = ownGroundOn() && (await (await code())?.ownHeights(OWN_MAP_URL, z, x, y, signal, heights, tiles!));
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

/** Where the tiles of a source go, by its tag in their address. */
const places = new Map<string, { map: MlMap; source: string }>();
let tags = 0;
const code = () => import("./own-ground-code").catch(() => null);

/** Our own heights of the US (lib/map/own-ground) and the free elevation tiles for MapLibre, without the sea floor and the wild values (lib/map/elevation). For `source` of `map`: ours ask it to draw a tile again once its fine heights are there. */
export function elevationSource(map: MlMap, source: string) {
  // On a slow line, or for someone saving data, a zoom coarser: a third of the data, a little softer.
  const spec = { ...TERRAIN_SOURCE, tileSize: slowConnection() ? SIZE * 2 : SIZE };
  if (!readsExactly()) return { ...spec, tiles: [...TERRAIN_SOURCE.tiles] };
  tiles ??= new ElevationTiles(load, keep());
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol(SCHEME, async ({ url }, { signal }) => {
    const [tag, key] = url.slice(`${SCHEME}://`.length).split(/\/(.*)/) as [string, string];
    const own = ownGroundOn() && (await code());
    const px = await (own ? own.heightsNow(places, tag, key, signal, tiles!) : tiles!.get(key, signal));
    // A new picture each time: MapLibre hands it on to its worker.
    return { data: await createImageBitmap(new ImageData(px, SIZE, SIZE), EXACT) };
  });
  const tag = `${++tags}`;
  if (ownGroundOn()) places.set(tag, { map, source });
  return { ...spec, tiles: [`${SCHEME}://${tag}/{z}/{x}/{y}`], ...(ownGroundOn() && { maxzoom: TERRAIN_SOURCE.maxzoom + 1 }) };
}
