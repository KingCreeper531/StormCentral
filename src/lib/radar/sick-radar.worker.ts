/// <reference lib="webworker" />
/**
 * Looks whether a radar shows the ground (sick-radar.ts has the rules), each step only when the one before gives reason
 * to: the radar's own small picture, the national map's, then the scan itself beside that map, and its correlation.
 */
import { L3_BUCKET, l3Time, parseKeys } from "../pro/nexrad/aws";
import { parseLevel3 } from "../pro/nexrad/level3";
import { wmsUrl, type Grid } from "./nowcast-view";
import { dbzOf } from "./recolor";
import { aloneKm2, enlarged, isSick, LOOK_DBZ, LOOK_KM, LOOK_KM2, onGrid, SAME_SCAN_MS, scanFiles, SICK_KM2, strongKm2, type SickAnswer, type SickJob } from "./sick-radar";

declare const self: DedicatedWorkerGlobalScope;

async function ask(url: string, signal: AbortSignal): Promise<Response> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status}`);
  return res;
}

/** So much too low a value is read from NOAA's colors, from its weakest echo to 43 dBZ (12 radars and the national map against their own files, December 24, 2026). */
const READ_LOW = 2.5;

async function picture(template: string, g: Grid, signal: AbortSignal): Promise<Float32Array> {
  const bmp = await createImageBitmap(await (await ask(wmsUrl(template, g), signal)).blob());
  const ctx = new OffscreenCanvas(g.width, g.height).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return dbzOf(ctx.getImageData(0, 0, g.width, g.height).data).map((v) => v + READ_LOW);
}

async function look({ icao, time, grid, one, national }: SickJob, signal: AbortSignal): Promise<boolean | null> {
  const w = grid.width;
  const own = enlarged(await picture(one, { ...grid, width: w / LOOK_KM, height: w / LOOK_KM }, signal), w);
  if (strongKm2(own, w, LOOK_DBZ) < LOOK_KM2) return false;
  const map = await picture(national, grid, signal);
  if (aloneKm2(own, map, w, LOOK_DBZ) < LOOK_KM2) return false;
  // So far only the pictures said it.
  const keys = parseKeys(await (await ask(`${L3_BUCKET}/?list-type=2&prefix=${scanFiles(icao, time)}`, signal)).text());
  const file = async (key: string) => parseLevel3(new Uint8Array(await (await ask(`${L3_BUCKET}/${key}`, signal)).arrayBuffer()));
  const key = keys.find((k) => Math.abs(l3Time(k) - time) < SAME_SCAN_MS);
  // Not there yet.
  if (!key) return null;
  const scan = await file(key);
  if (aloneKm2(onGrid(scan, grid), map, w) < SICK_KM2) return false;
  return isSick(scan, await file(key.replace("_N0B_", "_N0C_")));
}

self.onmessage = (e: MessageEvent<SickJob>) => {
  const { id } = e.data;
  look(e.data, AbortSignal.timeout(30_000)).then(
    (sick) => self.postMessage({ id, sick } satisfies SickAnswer),
    () => self.postMessage({ id, sick: null } satisfies SickAnswer),
  );
};
