/// <reference lib="webworker" />
/**
 * Looks whether a radar shows the ground (sick-radar.ts has the rules), each step only when the one before gives reason
 * to: the radar's own small picture, the national map's, and then the scan and its correlation themselves.
 */
import { L3_BUCKET, l3Time, parseKeys } from "../pro/nexrad/aws";
import { parseLevel3 } from "../pro/nexrad/level3";
import { wmsUrl, type Grid } from "./nowcast-view";
import { dbzOf } from "./recolor";
import { alikeFiles, aloneKm2, isSick, SAME_SCAN_MS, SICK_KM2, strongKm2, type SickAnswer, type SickJob } from "./sick-radar";

declare const self: DedicatedWorkerGlobalScope;

async function ask(url: string, signal: AbortSignal): Promise<Response> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status}`);
  return res;
}

async function picture(template: string, g: Grid, signal: AbortSignal): Promise<Float32Array> {
  const bmp = await createImageBitmap(await (await ask(wmsUrl(template, g), signal)).blob());
  const ctx = new OffscreenCanvas(g.width, g.height).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return dbzOf(ctx.getImageData(0, 0, g.width, g.height).data);
}

async function look({ icao, time, grid, one, national }: SickJob, signal: AbortSignal): Promise<boolean | null> {
  const w = grid.width;
  const own = await picture(one, grid, signal);
  if (strongKm2(own, w) < SICK_KM2) return false;
  if (aloneKm2(own, await picture(national, grid, signal), w) < SICK_KM2) return false;
  const keys = parseKeys(await (await ask(`${L3_BUCKET}/?list-type=2&prefix=${alikeFiles(icao, time)}`, signal)).text());
  const key = keys.find((k) => Math.abs(l3Time(k) - time) < SAME_SCAN_MS);
  // It comes a little later than the picture.
  if (!key) return null;
  const [scan, alike] = await Promise.all([key.replace("_N0C_", "_N0B_"), key].map(async (k) => parseLevel3(new Uint8Array(await (await ask(`${L3_BUCKET}/${k}`, signal)).arrayBuffer()))));
  return isSick(scan!, alike!);
}

self.onmessage = (e: MessageEvent<SickJob>) => {
  const { id } = e.data;
  look(e.data, AbortSignal.timeout(30_000)).then(
    (sick) => self.postMessage({ id, sick } satisfies SickAnswer),
    () => self.postMessage({ id, sick: null } satisfies SickAnswer),
  );
};
