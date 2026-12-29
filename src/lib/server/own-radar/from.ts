import "server-only";
import { trueNow } from "@/lib/feeds/true-time";
import { BACK_MS, OWN_SOURCES, OWN_TILE, type OwnSourceId, STEP_MS } from "@/lib/radar/own/tiles";
import { askWorker, askWorkerForBytes, WorkerAway } from "../workers";
import { madeTile, readTile } from "./answer";
import { canHave, isOn, ownRadarHealth, ownTimes } from "./service";

/**
 * Who makes the radar pictures of other countries: this server itself, or a program of its own on the second one
 * (radar-server/), reached at ABROAD_RADAR_SERVER. Which countries there are is this server's setting either way
 * (ABROAD_RADAR). While the program is away nothing is made here in its place: the work would come back at the worst moment.
 */
const elsewhere = () => !process.env.VERCEL && !!process.env.ABROAD_RADAR_SERVER;

/** So long it has to say that it's there, and so long its word stands: a tile may take half a minute, and nobody should wait that long for a server that hangs. */
const HELLO_MS = 2_500;
const STANDS_MS = 10_000;
/** When it rests, that takes a while: so long nobody asks. */
const RESTS_MS = 60_000;
/** A little more than it takes itself for a list and for a tile at most (radar-server/answers.ts, TILE_WAIT_MS in service.ts). */
const TIMES_MS = 12_000;
const TILE_MS = 28_000;
const HOUR = 3_600_000;
/** A tile has some 70 KB at most. */
const MOST = 200_000;
/**
 * What comes goes on to people as a picture (the route says which kind, never the other server). Somebody who got into that
 * one could still send a wrong map; but nothing else than a PNG of a tile's size, colors by number as picture.ts writes it.
 */
const isOurs = (b: Buffer) => b.length > 33 && b.toString("latin1", 0, 8) === "\x89PNG\r\n\x1a\n" && b.toString("latin1", 12, 16) === "IHDR" && b.readUInt32BE(16) === OWN_TILE && b.readUInt32BE(20) === OWN_TILE && b[24] === 8 && b[25] === 3;
/** So many tiles are waited for at once at most. */
const AT_ONCE = 300;

/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralRadarThere?: { at: number; rests: number; asking: Promise<void> | null; open: number } };
const s = (g.__stormcentralRadarThere ??= { at: -Infinity, rests: -Infinity, asking: null, open: 0 });

/** It's well, but makes no pictures for now (radar-server/answers.ts). */
export class Resting extends Error {}

/** Rejects when it's away or rests. */
function there(): Promise<void> {
  if (performance.now() - s.at < STANDS_MS) return Promise.resolve();
  if (performance.now() - s.rests < RESTS_MS) return Promise.reject(new Resting("Own radar: resting"));
  return (s.asking ??= askWorker("radar", "/status", { ms: HELLO_MS, most: 10_000 })
    .then(({ status, body }) => {
      if (status !== 200) throw new WorkerAway("radar isn't well");
      if ((body as { resting?: unknown } | null)?.resting === true) {
        s.rests = performance.now();
        throw new Resting("Own radar: its server needs the room for something else");
      }
      s.at = performance.now();
    })
    .finally(() => (s.asking = null)));
}
/** Whatever goes wrong with it, the next one asks whether it's there first. */
async function asked<T>(work: () => Promise<T>): Promise<T> {
  await there();
  return work().catch((err: unknown) => {
    // (Also when it began to rest in between.)
    s.at = -Infinity;
    throw err;
  });
}

/** Which countries there are. Rejects while they can't be had: a page mustn't take it for none, and shows what doesn't come from here (radar/intl-load.ts). */
export async function radarsOn(): Promise<OwnSourceId[]> {
  const on = OWN_SOURCES.filter(isOn);
  if (on.length && elsewhere()) await there();
  return on;
}

/** When there are pictures of a country (service.ts). */
export async function radarTimes(src: OwnSourceId, minutes: number): Promise<number[]> {
  if (!elsewhere() || !isOn(src)) return ownTimes(src, minutes);
  return asked(async () => {
    const { status, body } = await askWorker("radar", `/times?src=${src}&minutes=${Math.round(minutes)}&now=${trueNow()}`, { ms: TIMES_MS, most: 10_000 });
    const times = (body as { times?: unknown } | null)?.times;
    if (status !== 200 || !Array.isArray(times)) throw new Error(`Own radar: no list, ${status}`);
    // By this server's clock, which knows better: what a loop can have, no more of them, and each on its step.
    const now = trueNow();
    const real = times.filter((t): t is number => Number.isInteger(t) && t % STEP_MS === 0 && t >= now - BACK_MS - HOUR && t <= now + 60_000);
    return [...new Set(real)].sort((a, b) => a - b).slice(-60);
  });
}

/** A tile, as `madeTile` in answer.ts. `path`: its address there. */
export async function radarTile(q: NonNullable<ReturnType<typeof readTile>>, path: string): Promise<Uint8Array | null | "none"> {
  if (!elsewhere() || !isOn(q.src) || (q.cut && !isOn("italy"))) return madeTile(q);
  // What there can't be isn't asked for: an empty answer would be kept for a day, and pass for dry.
  if (!canHave(q.src, q.time)) return "none";
  if (s.open >= AT_ONCE) throw new Error("Own radar: too many tiles at once");
  s.open++;
  try {
    return await asked(async () => {
      const { status, body } = await askWorkerForBytes("radar", `/tile/${path}`, { ms: TILE_MS, most: MOST });
      if (status === 204) return null;
      if (status === 404) return "none";
      if (status !== 200) throw new Error(`Own radar: no tile, ${status}`);
      if (!isOurs(body)) throw new Error("Own radar: that's no tile of ours");
      return body;
    });
  } finally {
    s.open--;
  }
}

/** For the health page. The second server's is under `workers` there. */
export const radarHealth = () => (elsewhere() ? undefined : ownRadarHealth());
