/**
 * Asks a worker of its own whether a radar's scans show the ground (sick-radar.ts). Every scan is looked at once,
 * however many views show it. Loaded with the line that says so (components/radar/sick-radar-note.tsx), not before.
 */
import { nearAlerts } from "../near-alerts";
import type { WeatherAlert } from "../api/types";
import { restWorker } from "../worker-rest";
import { areaAt } from "./areas";
import { noaaFrame, noaaLayerFor, noaaTilesUsable } from "./noaa";
import { readingGrid } from "./reading";
import type { SickAnswer, SickJob } from "./sick-radar";
import { getSite } from "./site-utils";

/** NOAA's pictures go back two hours; older ones it answers with the oldest it has, which is another scan. */
export const LOOKS_BACK_MS = 110 * 60_000;
/** The national map has a scan in it this long after it began. */
const MERGED_MS = 3 * 60_000;
const KEEP = 500;

const known = new Map<string, Promise<boolean | null>>();
const waiting = new Map<number, (sick: boolean | null) => void>();
let worker: Worker | null = null;
let nextId = 1;

function run(job: Omit<SickJob, "id">): Promise<boolean | null> {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return Promise.resolve(null);
  try {
    if (!worker) {
      // A classic worker: Turbopack's worker bootstrap loads its chunks with importScripts.
      const w = new Worker(new URL("./sick-radar.worker.ts", import.meta.url));
      const rest = restWorker(
        () => {
          w.terminate();
          if (worker === w) worker = null;
        },
        () => waiting.size > 0,
      );
      w.onmessage = (e: MessageEvent<SickAnswer>) => {
        rest.used();
        waiting.get(e.data.id)?.(e.data.sick);
        waiting.delete(e.data.id);
      };
      w.onerror = (e) => {
        e.preventDefault();
        rest.stop();
        w.terminate();
        worker = null;
        for (const answer of waiting.values()) answer(null);
        waiting.clear();
      };
      worker = w;
    }
  } catch {
    return Promise.resolve(null);
  }
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker!.postMessage({ ...job, id } satisfies SickJob);
  });
}

/** Whether it can be told of this radar at all: NOAA's server has pictures of it, and a national map to hold them against. */
export function canTell(icao: string): boolean {
  const site = getSite(icao);
  return !!site && !!areaAt(site) && !!noaaLayerFor(icao, "N0B");
}

/** Whether a radar's round that began at `time` shows the ground; null when that can't be told, or not yet: then it may be asked again. */
export function showsGround(icao: string, time: number): Promise<boolean | null> {
  const key = `${icao}|${Math.floor(time / 60_000)}`;
  const before = known.get(key);
  if (before) return before;
  const answer = (async () => {
    const site = getSite(icao);
    const layer = noaaLayerFor(icao, "N0B");
    const area = site && areaAt(site);
    if (!site || !layer || !area || !(await noaaTilesUsable())) return null;
    const at = (l: typeof layer, ms: number) => noaaFrame(l, new Date(ms).toISOString()).tileUrl;
    return run({ icao, time, grid: readingGrid(site.lat, site.lon), one: at(layer, time), national: at(noaaLayerFor(null, "N0Q", area)!, time + MERGED_MS) });
  })();
  known.set(key, answer);
  if (known.size > KEEP) known.delete(known.keys().next().value!);
  void answer.then((sick) => sick === null && known.delete(key));
  return answer;
}

/** How far from the radar a warning is in its picture. */
const PICTURE_KM = 230;
/** Whether a warning is in effect in this radar's picture: a false one is no reason to doubt it. */
export function warnedInPicture(icao: string, alerts: readonly WeatherAlert[]): boolean {
  const radar = getSite(icao);
  return !!radar && nearAlerts(alerts, [], radar, PICTURE_KM).length > 0;
}
