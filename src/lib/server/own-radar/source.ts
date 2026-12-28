import type { OwnSourceId } from "@/lib/radar/own/tiles";

/** Fetches a file whole, with our plain name, a time limit and a limit on its size. Rejects on anything but a 200. */
export type Get = (url: string) => Promise<Uint8Array<ArrayBuffer>>;

/** One country's (or continent's) radar as our server makes pictures of it. */
export interface OwnSource {
  id: OwnSourceId;
  /** The picture, some 1 km a pixel, and where on it (column, row) a place lies. */
  width: number;
  height: number;
  toPicture: (lat: number, lon: number, out: Float64Array | number[]) => Float64Array | number[];
  /** A loop takes the pictures of these steps, and the newest. */
  loopMs: number;
  /** So long a list stands, where that's longer than usual (LIST_MS in service.ts). */
  listMs?: number;
  /** The times there are pictures of between `from` and `now`, in any order. */
  list(now: number, from: number, get: Get): Promise<number[]>;
  /** Writes a picture's levels (radar/own/levels.ts) into `px`, which is all UNSEEN, and returns where the radars stand it's made from. */
  read(time: number, px: Uint8Array, get: Get): Promise<(readonly [column: number, row: number])[]>;
}
