/// <reference lib="webworker" />
/**
 * Makes one GIF (gif.ts) off the main thread. It says when it's there, then
 * takes the pictures, tells after each one, and ends with the file. The page
 * stops it by ending the worker.
 */
import { encodeGif, type GifJob } from "./gif";

declare const self: DedicatedWorkerGlobalScope;

export type GifMessage = { ready: true } | { done: number } | { file: Uint8Array<ArrayBuffer> } | { error: string };

self.onmessage = (e: MessageEvent<GifJob>) => {
  try {
    const making = encodeGif(e.data);
    let step = making.next();
    for (; !step.done; step = making.next()) self.postMessage({ done: step.value } satisfies GifMessage);
    self.postMessage({ file: step.value } satisfies GifMessage, [step.value.buffer]);
  } catch (err) {
    self.postMessage({ error: String((err as Error)?.message ?? err) } satisfies GifMessage);
  }
};
self.postMessage({ ready: true } satisfies GifMessage);
