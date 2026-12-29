/** One tile of a GOES picture: fetched, looked at, and infrared repainted in gray. Runs in goes.worker.ts, or on the page where a worker can't draw. */
import { grayClouds } from "./gray-clouds";
import { satelliteSees } from "./satellite-sight";

/** A question that hangs counts as failed. */
export const TILE_TIMEOUT_MS = 15_000;
/** So much of a tile may be see-through where the satellite sees all of it. */
const HOLES = 0.002;

/** Tile numbers in GIBS's addresses: …_Level6/{z}/{y}/{x}.png. */
export function tileOf(url: string): { x: number; y: number; z: number; sat: "east" | "west" } | null {
  const m = /\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url);
  return m && { z: Number(m[1]), y: Number(m[2]), x: Number(m[3]), sat: url.includes("GOES-West") ? "west" : "east" };
}

/** Whether all of the tile lies where the satellite sees: past the Earth's edge an empty one is right. */
export function inSight(url: string): boolean {
  const t = tileOf(url);
  if (!t) return false;
  const n = 2 ** t.z;
  const lon = (x: number) => (x / n) * 360 - 180;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const steps = [0, 0.5, 1];
  return steps.every((dx) => steps.every((dy) => satelliteSees(t.sat, lon(t.x + dx), lat(t.y + dy))));
}

/**
 * The layers that are whole wherever the satellite sees. Air Mass has large see-through parts by nature and Fire Temperature
 * in the dark: of those only a tile that isn't there at all (404) has failed.
 */
const WITHOUT_HOLES = /_ABI_(Band13|Band2|GeoColor|Dust)/;

/** What a tile's pixels tell where all of it is in sight: GIBS writes a picture piece by piece, some of it all black at first. */
export function isWhole(rgba: Uint8ClampedArray): boolean {
  let holes = 0;
  let light = false;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < 255) holes++;
    if (rgba[i]! || rgba[i + 1]! || rgba[i + 2]!) light = true;
  }
  return light && holes <= (rgba.length / 4) * HOLES;
}

export type Drawing = Pick<CanvasRenderingContext2D, "clearRect" | "drawImage" | "getImageData" | "putImageData">;

/** `status` 404: rightly not there. Any other counts as failed and is asked for again. */
export class TileError extends Error {
  constructor(readonly status: number) {
    super(`GIBS tile: ${status}`);
  }
}

/** The picture, drawn on `on`; its size. */
export async function drawTile(url: string, gray: boolean, on: (w: number, h: number) => Drawing, signal: AbortSignal): Promise<void> {
  const res = await fetch(url, { signal });
  const all = inSight(url);
  // One that isn't there yet: only where there's nothing to see is that no failure.
  if (res.status === 404) throw new TileError(all ? 503 : 404);
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new TileError(res.ok ? 503 : res.status);
  const picture = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
  const { width, height } = picture;
  const canvas = on(width, height);
  canvas.clearRect(0, 0, width, height);
  canvas.drawImage(picture, 0, 0);
  picture.close();
  const check = all && WITHOUT_HOLES.test(url);
  if (!check && !gray) return;
  const pixels = canvas.getImageData(0, 0, width, height);
  if (check && !isWhole(pixels.data)) throw new TileError(503);
  if (!gray) return;
  grayClouds(pixels.data, width);
  canvas.putImageData(pixels, 0, 0);
}
