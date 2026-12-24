/// <reference lib="webworker" />
/**
 * Future radar off the main thread: draws two recent scans of each radar the
 * map shows onto a Web Mercator grid over the view (the same CORS-open tiles,
 * or one WMS image for a tilted map), measures how the echoes moved, and renders the frames
 * 10 … 60 minutes ahead as PNGs (lib/radar/nowcast.ts has the method).
 */
import { advectFrames, echoCover, echoIntensity, layOver, leadFade, motionField, type Motion } from "./nowcast";
import {
  kmPerPixel,
  motionFactor,
  NOWCAST_STEP_MIN,
  tileUrl,
  tileZoom,
  tilesFor,
  wmsTileUrl,
  wmsUrl,
  type Grid,
  type NowcastJob,
  type NowcastLayer,
  type NowcastRequest,
  type NowcastResponse,
  type NowcastSource,
  type ReadingJob,
  type ReadingResponse,
} from "./nowcast-view";
import { readingGrid, readPicture } from "./reading";
import { dbzOf, keepBeyondNoaa, recolor, scaleOf } from "./recolor";

declare const self: DedicatedWorkerGlobalScope;

/** Only the newest job runs; a new one (or a cancel) aborts the rest. */
let current = 0;
const controllers = new Map<number, AbortController>();

async function bitmap(url: string, signal: AbortSignal): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch (err) {
    if (signal.aborted) throw err;
    return null;
  }
}

/** A tile that failed is asked for once more, this long after the others are in. */
const AGAIN_MS = 1_000;
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok, stop) => {
    const timer = setTimeout(ok, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), stop(signal.reason as Error)), { once: true });
  });

interface Scan {
  picture: ImageData;
  /** How strong its echoes are, for the motion: of the whole picture, also where only a part of it is shown (`whole`). */
  echoes: Float32Array;
  whole: boolean;
}

/** A scan drawn onto the grid (nearest-pixel, so its palette colours stay exact), or null when it didn't load. */
async function draw(src: NowcastSource, g: Grid, tilesAt: number | null, signal: AbortSignal): Promise<Scan | null> {
  const canvas = new OffscreenCanvas(g.width, g.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  const wms = src.template.includes("{bbox-epsg-3857}");
  const canada = scaleOf(src.template) === "canada";
  const scan = (): Scan => {
    const picture = ctx.getImageData(0, 0, g.width, g.height);
    if (canada) recolor(picture.data, "canada", "noaa");
    const echoes = echoIntensity(picture.data, g.width, g.height);
    // As on the map (recolor.worker.ts): only where NOAA's end, and in NOAA's colours.
    if (canada) keepBeyondNoaa(picture.data, g.width, [g.west, g.south, g.east, g.north]);
    return { picture, echoes, whole: canada };
  };
  /** One picture of it all. */
  const whole = async () => {
    const bmp = await bitmap(wmsUrl(src.template, g), signal);
    if (!bmp) return null;
    ctx.drawImage(bmp, 0, 0, g.width, g.height);
    bmp.close();
    return scan();
  };
  // Canada's as one picture too: that's how it was measured.
  if (wms && (tilesAt === null || canada)) return whole();

  const z = wms ? Math.max(src.minzoom, Math.min(src.maxzoom, tilesAt!)) : tileZoom(g, src.minzoom, src.maxzoom, src.tileSize);
  const cover = tilesFor(g, z, src.tileSize);
  const mosaic = new OffscreenCanvas(Math.max(1, Math.ceil(cover.width)), Math.max(1, Math.ceil(cover.height)));
  const mctx = mosaic.getContext("2d");
  if (!mctx) return null;
  mctx.imageSmoothingEnabled = false;
  const tile = (t: (typeof cover.tiles)[number]) => bitmap((wms ? wmsTileUrl : tileUrl)(src.template, t), signal);
  let bmps = await Promise.all(cover.tiles.map(tile));
  if (wms && !bmps.every(Boolean)) {
    await pause(AGAIN_MS, signal);
    bmps = await Promise.all(bmps.map((bmp, i) => bmp ?? tile(cover.tiles[i]!)));
    // NOAA has every tile, a dry one as well: a hole is a failure, and storms in it would be gone for the next hour.
    if (!bmps.every(Boolean)) {
      for (const bmp of bmps) bmp?.close();
      return whole();
    }
  }
  let drawn = 0;
  bmps.forEach((bmp, i) => {
    if (!bmp) return;
    const t = cover.tiles[i]!;
    mctx.drawImage(bmp, t.px, t.py, src.tileSize, src.tileSize);
    bmp.close();
    drawn++;
  });
  // The others leave out what lies outside their radars. Most of the view missing would read as storms dying: better no future at all.
  if (drawn < cover.tiles.length * 0.75) return null;
  ctx.drawImage(mosaic, 0, 0, cover.width, cover.height, 0, 0, g.width, g.height);
  return scan();
}

async function run(job: NowcastJob, signal: AbortSignal): Promise<NowcastResponse> {
  const g = job.grid;
  const failed = { id: job.id, ok: false, gap: "failed" } as const;
  const drawn = await Promise.all(job.layers.map(async (layer) => ({ layer, scans: await Promise.all([draw(layer.older, g, job.tilesAt, signal), draw(layer.newer, g, job.tilesAt, signal)]) })));
  const without: string[] = [];
  const layers: { layer: NowcastLayer; newest: ImageData; perMin: Motion | null; echoes: boolean }[] = [];
  for (const { layer, scans } of drawn) {
    const [older, newer] = scans;
    if (!older || !newer) {
      without.push(layer.id);
      continue;
    }
    const m = motionField(older.echoes, newer.echoes, g.width, g.height, motionFactor(g), { pixelKm: kmPerPixel(g) });
    const perMin = m && { ...m, u: m.u.map((x) => x / layer.gapMin), v: m.v.map((x) => x / layer.gapMin) };
    // Canada's composite sees both sides of the line where NOAA's picture ends. Measured on each side alone, that
    // line stands still and holds the rain beside it back: a gap opens there. So one motion moves both.
    if (newer.whole && perMin) for (const l of layers) if (l.layer.id === "loop") l.perMin = perMin;
    const echoes = newer.whole ? echoCover(echoIntensity(newer.picture.data, g.width, g.height)) > 0 : echoCover(newer.echoes) > 0;
    layers.push({ layer, newest: newer.picture, perMin, echoes });
  }
  if (!layers.length) return failed;
  const wet = layers.filter((l) => l.echoes);
  // What didn't load could have rain in it: that's no dry map.
  if (!wet.length) return without.length ? failed : { id: job.id, ok: false, gap: "dry" };
  const leading = wet.find((l) => l.perMin)?.perMin;
  if (!leading) return { id: job.id, ok: false, gap: "few" };
  const canvas = new OffscreenCanvas(g.width, g.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return failed;
  const frames: { lead: number; image: Blob }[] = [];
  const wanted = new Set(job.leads);
  const steps = Math.round(Math.max(...job.leads) / NOWCAST_STEP_MIN);
  // A few echoes at the edge of another radar move with the rest.
  const runs = wet.map(({ layer, newest, perMin }) => advectFrames(newest.data, g.width, g.height, perMin ?? leading, steps, NOWCAST_STEP_MIN, (s) => leadFade(s * NOWCAST_STEP_MIN), layer.behindMin));
  for (let step = 1; step <= steps; step++) {
    const parts = runs.map((r) => r.next().value as Uint8ClampedArray<ArrayBuffer>);
    if (signal.aborted || job.id !== current) throw new DOMException("Superseded", "AbortError");
    const lead = step * NOWCAST_STEP_MIN;
    if (!wanted.has(lead)) continue;
    const picture = parts.at(-1)!;
    for (const over of parts.slice(0, -1).reverse()) layOver(picture, over);
    ctx.putImageData(new ImageData(picture, g.width, g.height), 0, 0);
    frames.push({ lead, image: await canvas.convertToBlob({ type: "image/png" }) });
  }
  return { id: job.id, ok: true, frames, without };
}

/** The small pictures readings were made from, by address. NOAA lets a browser keep them two minutes, and the newest one is the older one a quarter of an hour later. */
const small = new Map<string, Scan>();
const KEEP = 8;

async function readable(src: NowcastSource, g: Grid, signal: AbortSignal): Promise<Scan | null> {
  const key = `${src.template}|${g.west}|${g.north}`;
  const scan = small.get(key) ?? (await draw(src, g, null, signal));
  if (!scan) return null;
  small.set(key, scan);
  if (small.size > KEEP) small.delete(small.keys().next().value!);
  return scan;
}

async function read(job: ReadingJob, signal: AbortSignal): Promise<ReadingResponse> {
  const g = readingGrid(job.lat, job.lon);
  const [older, newer] = await Promise.all([readable(job.older, g, signal), readable(job.newer, g, signal)]);
  if (!older || !newer) return { id: job.id, reading: null };
  const m = motionField(older.echoes, newer.echoes, g.width, g.height, motionFactor(g), { pixelKm: kmPerPixel(g) });
  const perMin = m && { ...m, u: m.u.map((x) => x / job.gapMin), v: m.v.map((x) => x / job.gapMin) };
  return { id: job.id, reading: readPicture(dbzOf(newer.picture.data), g.width, perMin) };
}

self.onmessage = (e: MessageEvent<NowcastRequest>) => {
  const msg = e.data;
  if (msg.type === "read") {
    read(msg, AbortSignal.timeout(30_000)).then(
      (res) => self.postMessage(res),
      () => self.postMessage({ id: msg.id, reading: null } satisfies ReadingResponse),
    );
    return;
  }
  if (msg.type === "cancel") {
    controllers.get(msg.id)?.abort();
    controllers.delete(msg.id);
    return;
  }
  for (const c of controllers.values()) c.abort();
  controllers.clear();
  current = msg.id;
  const ctl = new AbortController();
  controllers.set(msg.id, ctl);
  run(msg, ctl.signal).then(
    (res) => {
      controllers.delete(msg.id);
      if (msg.id === current) self.postMessage(res);
    },
    (err: unknown) => {
      controllers.delete(msg.id);
      if (ctl.signal.aborted || msg.id !== current) return;
      self.postMessage({ id: msg.id, ok: false, gap: "failed", error: err instanceof Error ? err.message : String(err) } satisfies NowcastResponse);
    },
  );
};
