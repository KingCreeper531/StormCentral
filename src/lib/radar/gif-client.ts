/**
 * Makes a GIF in a worker of its own (gif.worker.ts), so the page goes on
 * moving and an export can be cancelled at any moment. Where no worker starts,
 * the page makes it itself, with a pause after every picture.
 */
import type { GifJob } from "./gif";
import type { GifMessage } from "./gif.worker";

/**
 * The file. The pictures move to the worker, so they're empty afterwards.
 * `onDone` gets how many are done. Rejects with the signal's reason when it's
 * aborted.
 */
export async function makeGif(job: GifJob, onDone: (pictures: number) => void, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal?.throwIfAborted();
  const worker = await startWorker(signal);
  if (!worker) {
    signal?.throwIfAborted();
    return makeHere(job, onDone, signal);
  }
  let stop = () => {};
  try {
    signal?.throwIfAborted();
    return await new Promise((resolve, reject) => {
      stop = () => reject(signal?.reason);
      signal?.addEventListener("abort", stop);
      worker.onmessage = ({ data }: MessageEvent<GifMessage>) => {
        if ("done" in data) onDone(data.done);
        else if ("file" in data) resolve(data.file);
        else if ("error" in data) reject(new Error(data.error));
      };
      worker.onerror = (e) => {
        e.preventDefault();
        reject(new Error(FAILED));
      };
      worker.postMessage(job, job.pictures.map((p) => p.buffer as ArrayBuffer));
    });
  } finally {
    signal?.removeEventListener("abort", stop);
    worker.terminate();
  }
}

const FAILED = "The export failed.";

/** A worker that said it's there, or null. Only then do the pictures go to it: with one that never starts they'd be lost. */
function startWorker(signal?: AbortSignal): Promise<Worker | null> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      // A classic worker: Turbopack's worker bootstrap loads its chunks with importScripts.
      worker = new Worker(new URL("./gif.worker.ts", import.meta.url));
    } catch {
      return resolve(null);
    }
    const settle = (there: boolean) => {
      signal?.removeEventListener("abort", stop);
      if (!there) worker.terminate();
      resolve(there ? worker : null);
    };
    const stop = () => settle(false);
    signal?.addEventListener("abort", stop);
    worker.onmessage = () => settle(true);
    worker.onerror = (e) => {
      e.preventDefault();
      settle(false);
    };
  });
}

async function makeHere(job: GifJob, onDone: (pictures: number) => void, signal?: AbortSignal) {
  const { encodeGif } = await import("./gif");
  const making = encodeGif(job);
  let step = making.next();
  for (; !step.done; step = making.next()) {
    onDone(step.value);
    await new Promise((r) => setTimeout(r, 0));
    signal?.throwIfAborted();
  }
  return step.value;
}
