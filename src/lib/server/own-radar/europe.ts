import "server-only";
import { EU_HEIGHT, EU_PROJ, EU_WIDTH, toPicture } from "@/lib/radar/own/europe";
import { EUROPE_SITES } from "@/lib/radar/own/europe-sites";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { OWN_BOXES, readStamp, stampOf } from "@/lib/radar/own/tiles";
import { openHdf5, text } from "./hdf5";
import type { OwnSource } from "./source";

/** Europe's radar from OPERA's open file store (radar/own/europe.ts has whose it is and the terms). */

/** The store and its twin, which gets its own copy of everything. */
const STORES = ["https://s3.r1.cloud.eumetsat.int/openradar-24h", "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup"] as const;
/** The one that did best last time is asked first. */
let first = 0;
/** For tests. */
export const mainFirst = () => void (first = 0);
/** So long one of them has for an answer before the other is asked too. A list takes under a second, a file one or two. */
const LIST_MS = 5_000;
const FILE_MS = 10_000;
/** A list whose newest picture is older than this may be of a store that stands still: pictures come 4 to 7 minutes after their time. */
const STANDS_STILL_MS = 15 * 60_000;

/** Asks one store, and the other when that one fails or, by `good`, has too little. The better of two poor answers is the one with more (`worth`). */
async function fromStores<T>(ask: (base: string) => Promise<T>, good: (got: T) => boolean = () => true, worth: (got: T) => number = () => 0): Promise<T> {
  let best: { got: T; n: number } | null = null;
  let why: unknown;
  for (let i = 0; i < STORES.length; i++) {
    const n = (first + i) % STORES.length;
    try {
      const got = await ask(STORES[n]!);
      if (!best || worth(got) > worth(best.got)) best = { got, n };
      if (good(got)) break;
    } catch (err) {
      why = err;
    }
  }
  if (!best) throw why;
  first = best.n;
  return best.got;
}

const NODATA = -9999000;
const UNDETECT = -8888000;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10).replace(/-/g, "/");

/** The times in a store's list of files (S3's XML). */
export function timesIn(xml: string): number[] {
  if (!xml.includes("<ListBucketResult")) throw new Error("not a list of files");
  return [...xml.matchAll(/<Key>[^<]*\/OPERA@(\d{8}T\d{4})@0@DBZH\.h5<\/Key>/g)].map((m) => readStamp(m[1]!)).filter((t) => t !== null);
}

/** The levels of a CIRRUS file, as they come, in `px` (all UNSEEN before), and where its radars stand on it. Throws on anything that isn't one. */
export async function readCirrus(bytes: Uint8Array<ArrayBuffer>, px: Uint8Array = new Uint8Array(EU_WIDTH * EU_HEIGHT)) {
  const file = openHdf5(bytes);
  const what = file.attrs("dataset1/data1/what");
  if (text(what.quantity) !== "DBZH" || Number(what.gain) !== 1 || Number(what.offset) !== 0 || Number(what.nodata) !== NODATA || Number(what.undetect) !== UNDETECT) throw new Error("other numbers than we know");
  const data = file.dataset("dataset1/data1/data");
  if (text(file.attrs("where").projdef) !== EU_PROJ || data.shape[0] !== EU_HEIGHT || data.shape[1] !== EU_WIDTH) throw new Error("another map than we know");
  const [rows, cols] = data.block as [number, number];
  let was = NODATA;
  let level = UNSEEN;
  // A block that isn't in the file wasn't looked at: that stays UNSEEN.
  for await (const { at, values } of data.blocks()) {
    const [row, col] = at as [number, number];
    const h = Math.min(rows, EU_HEIGHT - row);
    const w = Math.min(cols, EU_WIDTH - col);
    for (let y = 0; y < h; y++) {
      const to = (row + y) * EU_WIDTH + col;
      const from = y * cols;
      for (let x = 0; x < w; x++) {
        const d = values[from + x]!;
        // Neighbors are mostly alike.
        if (d !== was) {
          was = d;
          level = d === UNDETECT ? CLEAR : d > -200 && d < 200 ? levelOf(d) : UNSEEN;
        }
        px[to + x] = level;
      }
    }
  }
  // One we have no place for doesn't count: around it "far away" is said too often, never too seldom.
  const radars = [...text(file.attrs("how").nodes).matchAll(/[a-z]{5}/g)].flatMap(([name]) => {
    const site = EUROPE_SITES.get(name);
    return site ? [[...toPicture(...site)] as unknown as readonly [number, number]] : [];
  });
  return { px, radars };
}

export const EUROPE: OwnSource = {
  id: "opera",
  width: EU_WIDTH,
  height: EU_HEIGHT,
  toPicture,
  // Every other one, and the newest: half as much to load for whoever looks, and for our server.
  loopMs: 10 * 60_000,
  box: OWN_BOXES.opera,
  async list(now, from, get) {
    const days = [...new Set([dayOf(from), dayOf(now)])];
    const newest = (times: readonly number[]) => times.reduce((a, b) => Math.max(a, b), 0);
    return fromStores(async (base) => {
      const lists = await Promise.all(
        days.map(async (day, i) => {
          // Names sort by time: a day has three kinds of them every quarter of an hour, and only the last hours are of use.
          const after = i === 0 ? `&start-after=${encodeURIComponent(`${day}/OPERA/COMP/OPERA@${stampOf(from)}`)}` : "";
          return timesIn(new TextDecoder().decode(await get(`${base}/?list-type=2&max-keys=1000&prefix=${encodeURIComponent(`${day}/OPERA/COMP/OPERA@`)}${after}`, LIST_MS)));
        }),
      );
      return lists.flat();
    }, (times) => now - newest(times) < STANDS_STILL_MS, newest);
  },
  async read(time, px, get) {
    const name = `${dayOf(time)}/OPERA/COMP/OPERA@${stampOf(time)}@0@DBZH.h5`;
    const bytes = await fromStores((base) => get(`${base}/${name.split("/").map(encodeURIComponent).join("/")}`, FILE_MS));
    return (await readCirrus(bytes, px)).radars;
  },
};
