import { addProtocol, type Map as MlMap } from "maplibre-gl";
import { slowConnection } from "@/lib/connection";
import { TERRAIN_SOURCE } from "@/lib/map/style";
import { ownGroundOn } from "@/lib/own-map/switch";

/** The terrain shading (basemap-style), its layer and its source. */
export const HILLSHADE = "terrain-shade";
export const DEM_SHADE = "terrain-dem-shade";

const SCHEME = "elevation";
const SIZE = TERRAIN_SOURCE.tileSize;
export const freeTile = (key: string) => TERRAIN_SOURCE.tiles[0].replace("{z}/{x}/{y}", key);
/** Heights are colours here: nothing may touch them on the way. */
export const EXACT = { colorSpaceConversion: "none", premultiplyAlpha: "none" } as const;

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

/** Where the tiles of a source go, by its tag in their address. */
const places = new Map<string, { map: MlMap; source: string }>();
let tags = 0;
/** What gets a tile and makes it ready comes with the first source: who has neither shading nor 3D never loads it. */
const code = () => import("./own-ground-code").catch(() => null);

/** Our own heights of the US (lib/map/own-ground) and the free elevation tiles for MapLibre, without the sea floor and the wild values (lib/map/elevation). For `source` of `map`: ours ask it to draw a tile again once its fine heights are there. */
export function elevationSource(map: MlMap, source: string) {
  // On a slow line, or for someone saving data, a zoom coarser: a third of the data, a little softer.
  const spec = { ...TERRAIN_SOURCE, tileSize: slowConnection() ? SIZE * 2 : SIZE };
  if (!readsExactly()) return { ...spec, tiles: [...TERRAIN_SOURCE.tiles] };
  void code();
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol(SCHEME, async ({ url }, { signal }) => {
    const [tag, key] = url.slice(`${SCHEME}://`.length).split(/\/(.*)/) as [string, string];
    const ready = await code();
    // Without that code the free tile as it is: a sea floor is better than no mountains.
    return { data: await (ready ? ready.picture(places, tag, key, signal, canvas!) : fetch(freeTile(key), { signal }).then(async (r) => createImageBitmap(await r.blob(), EXACT))) };
  });
  const tag = `${++tags}`;
  if (ownGroundOn()) {
    places.set(tag, { map, source });
    map.once("remove", () => places.delete(tag));
  }
  return { ...spec, tiles: [`${SCHEME}://${tag}/{z}/{x}/{y}`], ...(ownGroundOn() && { maxzoom: TERRAIN_SOURCE.maxzoom + 1 }) };
}
