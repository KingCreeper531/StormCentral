/**
 * Runs future-radar jobs on one shared worker (nowcast.worker.ts). Only the
 * newest job matters: starting one supersedes the rest.
 */
import { restWorker } from "../worker-rest";
import { sees } from "./eyes";
import type { NowcastJob, NowcastLayer, NowcastResponse, ReadingJob, ReadingResponse } from "./nowcast-view";
import type { Reading } from "./reading";

let worker: Worker | null = null;
let rest: ReturnType<typeof restWorker> | undefined;
/** Set when the worker can't start here: no more attempts this session. */
let broken = false;
let nextId = 1;
const waiting = new Map<number, (r: NowcastResponse) => void>();
const reading = new Map<number, (r: Reading | null) => void>();

/** Workers that can draw (OffscreenCanvas) are needed; without them there's no future radar. */
export const nowcastSupported = () => !broken && typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";

function getWorker(): Worker | null {
  if (worker || !nowcastSupported()) return worker;
  try {
    // A classic worker: Turbopack's worker bootstrap loads its chunks with importScripts.
    const w = new Worker(new URL("./nowcast.worker.ts", import.meta.url));
    rest = restWorker(
      () => {
        w.terminate();
        if (worker === w) worker = null;
      },
      () => waiting.size + reading.size > 0,
    );
    w.onmessage = (e: MessageEvent<NowcastResponse | ReadingResponse>) => {
      rest?.used();
      if ("reading" in e.data) {
        reading.get(e.data.id)?.(e.data.reading);
        reading.delete(e.data.id);
        return;
      }
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
    };
    w.onerror = (e) => {
      e.preventDefault();
      for (const [id, resolve] of waiting) resolve({ id, ok: false, gap: "failed", error: e.message || "Future radar failed" });
      waiting.clear();
      for (const resolve of reading.values()) resolve(null);
      reading.clear();
      rest?.stop();
      w.terminate();
      worker = null;
      broken = true;
    };
    worker = w;
  } catch {
    broken = true;
  }
  return worker;
}

/** Starts a job, superseding any other; `cancel` stops it. */
export function runNowcast(job: Omit<NowcastJob, "type" | "id" | "layers"> & { layers: NowcastLayer[] }): { promise: Promise<NowcastResponse>; cancel: () => void } {
  const id = nextId++;
  const w = getWorker();
  if (!w) return { promise: Promise.resolve({ id, ok: false, gap: "none" }), cancel: () => {} };
  // The worker drops superseded jobs without answering: settle them here.
  for (const [other, resolve] of waiting) resolve({ id: other, ok: false });
  waiting.clear();
  const promise = new Promise<NowcastResponse>((resolve) => waiting.set(id, resolve));
  w.postMessage({ ...job, layers: job.layers.map((l) => ({ ...l, sees: sees(l.sees) })), type: "run", id } satisfies NowcastJob);
  return {
    promise,
    cancel: () => {
      waiting.get(id)?.({ id, ok: false });
      waiting.delete(id);
      w.postMessage({ type: "cancel", id });
    },
  };
}

/** What the picture shows around a place; null when it couldn't be read. */
export function runReading(job: Omit<ReadingJob, "type" | "id">): Promise<Reading | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    reading.set(id, resolve);
    w.postMessage({ ...job, type: "read", id } satisfies ReadingJob);
  });
}
