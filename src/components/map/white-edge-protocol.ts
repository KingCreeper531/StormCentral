import { addProtocol } from "maplibre-gl";
import { cutWhiteEdge } from "@/lib/radar/white-edge";

const SCHEME = "white-edge";

/** The picture without its white edge, or as it came where a browser can't draw off screen. */
async function picture(address: string, signal: AbortSignal): Promise<ArrayBuffer | ImageBitmap> {
  const answer = await fetch(address, { signal });
  // MapLibre knows by the number that a tile isn't there at all (404).
  if (!answer.ok) throw Object.assign(new Error(`${answer.status} for a ground picture`), { status: answer.status });
  const file = await answer.blob();
  try {
    const image = await createImageBitmap(file);
    const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true })!;
    canvas.drawImage(image, 0, 0);
    const pixels = canvas.getImageData(0, 0, image.width, image.height);
    if (image.width !== image.height || !cutWhiteEdge(pixels.data, image.width)) return image;
    image.close();
    return await createImageBitmap(pixels);
  } catch {
    return file.arrayBuffer();
  }
}

/** The address under which MapLibre gets the same tiles without their white edge (lib/radar/white-edge). */
export function withoutWhiteEdge(tiles: string): string {
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol(SCHEME, async ({ url }, { signal }) => ({ data: await picture(`https${url.slice(SCHEME.length)}`, signal) }));
  return tiles.replace(/^https/, SCHEME);
}
