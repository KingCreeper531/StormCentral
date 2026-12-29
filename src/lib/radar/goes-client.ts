/** GOES tiles for MapLibre: an address behind this scheme is fetched, checked and repainted (goes-tile.ts). */
import { addProtocol } from "maplibre-gl";
import { drawTile, TILE_TIMEOUT_MS, TileError } from "./goes-tile";

export type GoesRequest = { id: number; url: string; gray: boolean } | { id: number };
export type GoesAnswer = { id: number; image: ImageBitmap } | { id: number; status: number };

/** Radar's infrared is gray; Professional mode's pictures keep NASA's colors, with nothing of a radar under or over them. */
const SCHEMES = { gray: "goes-gray", asis: "goes" } as const;

let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, (a: GoesAnswer) => void>();

function theWorker(): Worker | null {
  if (worker || typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return worker;
  const w = new Worker(new URL("./goes.worker.ts", import.meta.url));
  w.onmessage = ({ data }: MessageEvent<GoesAnswer>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  w.onerror = (e) => {
    e.preventDefault();
    for (const [id, done] of waiting) done({ id, status: 0 });
    waiting.clear();
    w.terminate();
    worker = null;
  };
  return (worker = w);
}

async function onPage(url: string, gray: boolean, signal: AbortSignal): Promise<ImageBitmap> {
  const canvas = document.createElement("canvas");
  await drawTile(
    url,
    gray,
    (w, h) => {
      canvas.width = w;
      canvas.height = h;
      return canvas.getContext("2d", { willReadFrequently: true })!;
    },
    signal,
  );
  return createImageBitmap(canvas);
}

async function tile(url: string, gray: boolean, given: AbortSignal): Promise<ImageBitmap> {
  const stop = new AbortController();
  const end = () => stop.abort();
  given.addEventListener("abort", end);
  const timer = setTimeout(end, TILE_TIMEOUT_MS);
  try {
    const w = theWorker();
    if (!w) return await onPage(url, gray, stop.signal);
    const id = next++;
    const answer = await new Promise<GoesAnswer>((resolve) => {
      waiting.set(id, resolve);
      stop.signal.addEventListener("abort", () => {
        w.postMessage({ id } satisfies GoesRequest);
        // Not only once the worker says so: one that hangs would leave the tile loading for good.
        waiting.delete(id);
        resolve({ id, status: 0 });
      });
      w.postMessage({ id, url, gray } satisfies GoesRequest);
    });
    if ("image" in answer) return answer.image;
    throw new TileError(answer.status);
  } finally {
    clearTimeout(timer);
    given.removeEventListener("abort", end);
  }
}

let started = false;

/** The address MapLibre is given for such tiles. */
export function throughGoes(tileUrl: string, gray: boolean): string {
  if (!started)
    for (const [kind, scheme] of Object.entries(SCHEMES)) addProtocol(scheme, async ({ url }, { signal }) => ({ data: await tile(url.slice(scheme.length + 3), kind === "gray", signal) }));
  started = true;
  return `${gray ? SCHEMES.gray : SCHEMES.asis}://${tileUrl}`;
}
