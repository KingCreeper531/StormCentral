/// <reference lib="webworker" />
/** GOES tiles beside the page (goes-tile.ts): a loop is 70 of them and more, some 10 ms each. */
import { drawTile, TileError } from "./goes-tile";
import type { GoesAnswer, GoesRequest } from "./goes-client";

declare const self: DedicatedWorkerGlobalScope;

const running = new Map<number, AbortController>();

self.onmessage = async ({ data }: MessageEvent<GoesRequest>) => {
  if (!("url" in data)) return running.get(data.id)?.abort();
  const { id, url, gray } = data;
  const abort = new AbortController();
  running.set(id, abort);
  try {
    let canvas: OffscreenCanvas | null = null;
    await drawTile(url, gray, (w, h) => (canvas = new OffscreenCanvas(w, h)).getContext("2d", { willReadFrequently: true })!, abort.signal);
    const image = canvas!.transferToImageBitmap();
    self.postMessage({ id, image } satisfies GoesAnswer, [image]);
  } catch (e) {
    self.postMessage({ id, status: e instanceof TileError ? e.status : 0 } satisfies GoesAnswer);
  } finally {
    running.delete(id);
  }
};
