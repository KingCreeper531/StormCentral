import type { OwnSourceId } from "@/lib/radar/own/tiles";

/** Fetches a file whole, with our plain name, a limit on its size and one on the time (`ms`, 30 s by default). Rejects on anything but a 200. */
export type Get = (url: string, ms?: number) => Promise<Uint8Array<ArrayBuffer>>;

export type Side = "italy" | "rest";

/** One country's (or continent's) radar as our server makes pictures of it. */
export interface OwnSource {
  id: OwnSourceId;
  /** The picture, some 1 km a pixel, and where on it (column, row) a place lies. */
  width: number;
  height: number;
  toPicture: (lat: number, lon: number, out: Float64Array | number[]) => Float64Array | number[];
  /** What its tiles cover, [w, s, e, n] (OWN_BOXES): outside the picture that's striped. */
  box: readonly [number, number, number, number];
  /** Whether no radar sees a pixel, by its number, where the source knows that apart from the pictures: what the cleaning takes out there mustn't turn into dry. */
  blind?: (pixel: number) => boolean;
  /** Its tiles draw only on this side of Italy's line (radar/own/italy.ts); without it they draw everywhere. */
  side?: Side;
  /** A loop takes the pictures of these steps, and the newest. */
  loopMs: number;
  /** So long a list stands, where that's longer than usual (LIST_MS in service.ts). */
  listMs?: number;
  /** The times there are pictures of between `from` and `now`, in any order. */
  list(now: number, from: number, get: Get): Promise<number[]>;
  /** Writes a picture's levels (radar/own/levels.ts) into `px`, which is all UNSEEN, and returns where the radars stand it's made from, or null when the source doesn't say. */
  read(time: number, px: Uint8Array, get: Get): Promise<(readonly [column: number, row: number])[] | null>;
}
