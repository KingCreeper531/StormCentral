"use client";
/**
 * A worker that keeps the volumes it was sent: tens of megabytes each, so
 * they go over once and later requests only name them. The worker says when
 * it has let one go; then it's sent again.
 */
import type { Sweep } from "./nexrad/sweep";

export interface KeptVolume {
  /** Names the volume and moment (its URL and "REF", say). */
  key: string;
  sweeps: Sweep[];
}

export type KeepingReply<Made> = { id: number; ok: true; made: Made } | { id: number; ok: false; error: string; missing?: boolean };

/** The worker holds a lot of memory: unused this long, it goes (the next request starts another). */
const REST_MS = 3 * 60_000;
/** Volumes remembered as sent. */
const MOST_SENT = 8;

/** `start` makes the worker. The returned function asks it for something made from these volumes. */
export function keepingWorker<Job, Made>(start: () => Worker, name: string) {
  let worker: Worker | null = null;
  let nextId = 1;
  let rest: ReturnType<typeof setTimeout> | undefined;
  const waiting = new Map<number, (r: KeepingReply<Made>) => void>();
  const sent = new Set<string>();

  function reset(error: string) {
    for (const [id, resolve] of waiting) resolve({ id, ok: false, error });
    waiting.clear();
    sent.clear();
    worker?.terminate();
    worker = null;
  }

  function post(volumes: KeptVolume[], job: Job): Promise<KeepingReply<Made>> {
    if (!worker) {
      worker = start();
      worker.onmessage = (e: MessageEvent<KeepingReply<Made>>) => {
        waiting.get(e.data.id)?.(e.data);
        waiting.delete(e.data.id);
        clearTimeout(rest);
        rest = setTimeout(() => waiting.size || reset("Unused"), REST_MS);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        reset(e.message || `${name} failed`);
      };
    }
    const id = nextId++;
    clearTimeout(rest);
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      worker!.postMessage({ id, volumes, job });
    });
  }

  return async function ask(needed: readonly KeptVolume[], job: Job): Promise<Made> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const volumes = needed.filter((v) => !sent.has(v.key));
      // Marked before the answer: messages arrive in order, so a request sent meanwhile finds them there.
      for (const v of volumes) sent.add(v.key);
      while (sent.size > MOST_SENT) sent.delete(sent.values().next().value!);
      const r = await post(volumes, job);
      if (r.ok) return r.made;
      if (!r.missing) throw new Error(r.error);
      for (const v of needed) sent.delete(v.key);
    }
    throw new Error(`${name} lost the volume`);
  };
}
