import { addProtocol } from "maplibre-gl";
import { cleanElevation } from "@/lib/map/elevation";
import { TERRAIN_SOURCE } from "@/lib/map/style";

const SCHEME = "elevation";
const SIZE = TERRAIN_SOURCE.tileSize;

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

/** The free elevation tiles for MapLibre, without the sea floor and the wild values (lib/map/elevation). */
export function elevationSource() {
  if (!readsExactly()) return { ...TERRAIN_SOURCE, tiles: [...TERRAIN_SOURCE.tiles] };
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol(SCHEME, async ({ url }, abort) => {
    const [z, x, y] = url.slice(`${SCHEME}://`.length).split("/").map(Number) as [number, number, number];
    const res = await fetch(TERRAIN_SOURCE.tiles[0].replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`), { signal: abort.signal });
    if (!res.ok) throw new Error(`Elevation tile ${z}/${x}/${y}: ${res.status}`);
    const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const keep = { cacheControl: res.headers.get("cache-control"), expires: res.headers.get("expires") };
    canvas!.drawImage(image, 0, 0);
    const pixels = canvas!.getImageData(0, 0, SIZE, SIZE);
    if (!cleanElevation(pixels.data, SIZE, { z, x, y })) return { data: image, ...keep };
    image.close();
    canvas!.putImageData(pixels, 0, 0);
    return { data: canvas!.canvas.transferToImageBitmap(), ...keep };
  });
  return { ...TERRAIN_SOURCE, tiles: [`${SCHEME}://{z}/{x}/{y}`] };
}
