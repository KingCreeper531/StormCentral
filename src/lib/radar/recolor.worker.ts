/// <reference lib="webworker" />
/** Fetches radar pictures and repaints them (recolor.ts) beside the page, so the map doesn't stutter while a loop loads. */
import { EU_SOLID, isEurope } from "./europe/tiles";
import { scaleOf } from "./picture-colors";
import { boxOf, keepBeyondNoaa, recolor, type Paint } from "./recolor";
import type { RecolorAnswer, RecolorRequest } from "./recolor-client";

declare const self: DedicatedWorkerGlobalScope;

const running = new Map<number, AbortController>();
let canvas: OffscreenCanvasRenderingContext2D | null = null;

async function run(id: number, url: string, paint: Paint, signal: AbortSignal): Promise<{ answer: RecolorAnswer; give: Transferable[] }> {
  const res = await fetch(url, { signal });
  if (!res.ok) return { answer: { id, ok: false, status: res.status }, give: [] };
  const picture = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
  const { width, height } = picture;
  if (!canvas || canvas.canvas.width !== width || canvas.canvas.height !== height) canvas = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  // Nothing waits from here on: the next picture can use the same canvas.
  canvas!.clearRect(0, 0, width, height);
  canvas!.drawImage(picture, 0, 0);
  picture.close();
  const pixels = canvas!.getImageData(0, 0, width, height);
  const scale = scaleOf(url);
  const box = scale === "canada" ? boxOf(url) : null;
  if (box) keepBeyondNoaa(pixels.data, width, box);
  recolor(pixels.data, scale, paint, isEurope(url) ? EU_SOLID : 1);
  canvas!.putImageData(pixels, 0, 0);
  const image = canvas!.canvas.transferToImageBitmap();
  return { answer: { id, ok: true, image, cacheControl: res.headers.get("cache-control"), expires: res.headers.get("expires") }, give: [image] };
}

self.onmessage = ({ data }: MessageEvent<RecolorRequest>) => {
  if (!("url" in data)) return running.get(data.id)?.abort();
  const { id, url, paint } = data;
  const abort = new AbortController();
  running.set(id, abort);
  run(id, url, paint, abort.signal)
    .then(
      ({ answer, give }) => self.postMessage(answer, give),
      () => self.postMessage({ id, ok: false, status: 0 } satisfies RecolorAnswer),
    )
    .finally(() => running.delete(id));
};
