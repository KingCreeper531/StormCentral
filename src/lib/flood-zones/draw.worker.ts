/// <reference lib="webworker" />
/** Unpacks and draws the flood zones off the main thread (drawer.ts), so they never hold up the radar. */
import { addSquare, drawSquare } from "./drawer";
import type { DrawJob } from "./draw-client";

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async ({ data }: MessageEvent<DrawJob>) => {
  try {
    if (data.type === "add") self.postMessage({ id: data.id, cells: await addSquare(data.key, data.bytes) });
    else {
      const image = await drawSquare(data.z, data.x, data.y, data.look, data.ratio);
      self.postMessage({ id: data.id, image }, image ? [image] : []);
    }
  } catch (err) {
    self.postMessage({ id: data.id, error: err instanceof Error ? err.message : "Flood zones failed" });
  }
};
