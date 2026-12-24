/**
 * Radar pictures in the colour-blind safe colours for MapLibre: a frame whose
 * addresses start with this scheme is fetched and repainted by a worker
 * (recolor.worker.ts). The map's layers don't know the difference.
 */
import { addProtocol } from "maplibre-gl";
import type { RadarFrame } from "./frames";

export type RecolorRequest = { id: number; url: string } | { id: number };
export type RecolorAnswer = { id: number; ok: true; image: ImageBitmap; cacheControl: string | null; expires: string | null } | { id: number; ok: false; status: number };

const SCHEME = "safe-colors";

let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, (a: RecolorAnswer) => void>();

function start(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./recolor.worker.ts", import.meta.url));
  w.onmessage = ({ data }: MessageEvent<RecolorAnswer>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  w.onerror = (e) => {
    e.preventDefault();
    // Those pictures count as failed, and are asked for again with the next scan.
    for (const [id, done] of waiting) done({ id, ok: false, status: 0 });
    waiting.clear();
    w.terminate();
    worker = null;
  };
  addProtocol(SCHEME, async ({ url }, abort) => {
    const id = next++;
    const answer = await new Promise<RecolorAnswer>((resolve) => {
      waiting.set(id, resolve);
      abort.signal.addEventListener("abort", () => worker?.postMessage({ id } satisfies RecolorRequest));
      start().postMessage({ id, url: url.slice(SCHEME.length + 3) } satisfies RecolorRequest);
    });
    if (!answer.ok) throw Object.assign(new Error(`Radar picture: ${answer.status}`), { status: answer.status });
    return { data: answer.image, cacheControl: answer.cacheControl, expires: answer.expires };
  });
  return (worker = w);
}

let used = false;
let ahead = false;

/**
 * Gets the worker's code (6 kB) before anyone switches these colours on: without a connection it couldn't be had any
 * more, and the switch would take the radar away. The browser keeps the code; the worker itself goes again.
 */
export function recolorAhead() {
  if (ahead || used || worker) return;
  ahead = true;
  start();
  setTimeout(() => {
    if (used) return;
    worker?.terminate();
    worker = null;
  }, 10_000);
}

const done = new WeakMap<RadarFrame, RadarFrame>();

/** A loop's frames, repainted. Each keeps its place and gets a name of its own, so the map loads it anew. */
export function safeFrames(frames: RadarFrame[]): RadarFrame[] {
  if (!frames.length) return frames;
  used = true;
  start();
  return frames.map((f) => {
    if (f.sweep) return f;
    let safe = done.get(f);
    if (!safe) {
      const to = (url: string) => `${SCHEME}://${url}`;
      safe = { ...f, id: `${SCHEME}-${f.id}`, tileUrl: f.tileUrl && to(f.tileUrl), ...(f.image && { image: { ...f.image, url: to(f.image.url) } }) };
      done.set(f, safe);
    }
    return safe;
  });
}
