/// <reference lib="webworker" />
/**
 * Future radar off the main thread: draws two recent scans of each radar the
 * map shows onto a Web Mercator grid over the view (the same CORS-open tiles,
 * or one WMS image for a tilted map), measures how the echoes moved, and renders the frames
 * 10 … 60 minutes ahead as PNGs (lib/radar/nowcast.ts has the method).
 */
import { advectFrames, echoCover, echoIntensity, hatch, layOver, leadFade, motionAround, motionField, motionOn, UNKNOWN, type Around, type Motion } from "./nowcast";
import { NOWCAST_STEP_MIN, VIEW_MARGIN, type Grid, type NowcastJob, type NowcastRequest, type NowcastResponse, type NowcastSource, type ReadingJob, type ReadingResponse, type SeenLayer } from "./nowcast-view";
import { kmPerPixel, motionFactor, tileUrl, tileZoom, tilesFor, wmsTileUrl, wmsUrl } from "./nowcast-tiles";
import { fromMap, piecesFor, sheetOf, type Piece, type Worth } from "./from-map";
import { liftStripes } from "./own/stripes";
import { isOwnPicture } from "./own/tiles";
import { readingGrid, readPicture, unseenAround } from "./reading";
import { leaveUnseen, markUnseen, sightOf, unseen, wideGrid } from "./sight";
import { scaleOf } from "./picture-colors";
import { dbzOf, keepBeyondNoaa, recolor } from "./recolor";

declare const self: DedicatedWorkerGlobalScope;

/** Only the newest job runs; a new one (or a cancel) aborts the rest. */
let current = 0;
const controllers = new Map<number, AbortController>();

/** The wider pictures of a map that stays where it is, as they came: the newest scan of now is the older one a quarter of an hour later. */
const wides = new Map<string, Blob>();
const KEEP_WIDE = 12;
/** An address with a time in it always has the same picture. IEM's rolling ones ("15 minutes ago") get another every five minutes. */
const isFixed = (url: string) => /[?&]time=\d|\d{12}/i.test(url);

function keepWide(url: string, blob: Blob) {
  wides.delete(url);
  wides.set(url, blob);
  if (wides.size > KEEP_WIDE) wides.delete(wides.keys().next().value!);
}

async function bitmap(url: string, signal: AbortSignal, keep = false): Promise<ImageBitmap | null> {
  try {
    let blob = wides.get(url);
    if (!blob) {
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      blob = await res.blob();
    }
    const picture = await createImageBitmap(blob);
    if (keep && isFixed(url)) keepWide(url, blob);
    return picture;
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
  /** A tile is missing from it: its ground is `UNKNOWN`. */
  holed: boolean;
  /** A picture our server made: where no radar looks, or only one far away (own/stripes.ts). */
  marks?: Uint8Array;
}

/** A scan drawn onto the grid (nearest-pixel, so its palette colours stay exact), or null when it didn't load. `view`: what the map shows, whose tiles are here. */
async function draw(src: NowcastSource, g: Grid, tilesAt: number | null, signal: AbortSignal, keep = false, view?: NowcastJob["view"]): Promise<Scan | null> {
  const canvas = new OffscreenCanvas(g.width, g.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  const wms = src.template.includes("{bbox-epsg-3857}");
  const canada = scaleOf(src.template) === "canada";
  const scan = (): Scan => {
    const picture = ctx.getImageData(0, 0, g.width, g.height);
    if (canada) recolor(picture.data, "canada", "noaa");
    const marks = isOwnPicture(src.template) ? liftStripes(picture.data) : undefined;
    const echoes = echoIntensity(picture.data, g.width, g.height);
    // As on the map (recolor.worker.ts): only where NOAA's end, and in NOAA's colours.
    if (canada) keepBeyondNoaa(picture.data, g.width, [g.west, g.south, g.east, g.north]);
    return { picture, echoes, whole: canada, holed: false, marks };
  };
  /** One picture of it all. */
  const whole = async () => {
    const bmp = await bitmap(wmsUrl(src.template, g), signal, keep);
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
  const pieces: Piece[] = wms && view ? piecesFor(g, view, z, src.tileSize) : cover.tiles.map(({ px, py, ...tile }) => ({ x: px, y: py, width: src.tileSize, height: src.tileSize, tile }));
  const load = (p: Piece) => bitmap("box" in p ? wmsUrl(src.template, p.box) : (wms ? wmsTileUrl : tileUrl)(src.template, p.tile), signal, keep);
  let bmps = await Promise.all(pieces.map(load));
  if (!bmps.every(Boolean)) {
    await pause(AGAIN_MS, signal);
    bmps = await Promise.all(bmps.map((bmp, i) => bmp ?? load(pieces[i]!)));
    // NOAA has every tile, a dry one as well: a hole is a failure, and storms in it would be gone for the next hour.
    if (wms && !bmps.every(Boolean)) {
      for (const bmp of bmps) bmp?.close();
      return whole();
    }
  }
  let drawn = 0;
  bmps.forEach((bmp, i) => {
    if (!bmp) return;
    const p = pieces[i]!;
    mctx.drawImage(bmp, p.x, p.y, p.width, p.height);
    bmp.close();
    drawn++;
  });
  // Most of the view missing: better no future at all.
  if (drawn < pieces.length * 0.75) return null;
  ctx.drawImage(mosaic, 0, 0, cover.width, cover.height, 0, 0, g.width, g.height);
  const got = scan();
  if (drawn === pieces.length) return got;
  // IEM has an empty tile where its radars don't reach. One that doesn't come is a failure, and could be full of rain.
  const px = new Uint32Array(got.picture.data.buffer, got.picture.data.byteOffset, g.width * g.height);
  const [kx, ky] = [g.width / cover.width, g.height / cover.height];
  cover.tiles.forEach((t, i) => {
    if (bmps[i]) return;
    const [x0, x1] = [t.px, t.px + src.tileSize].map((v) => Math.min(g.width, Math.max(0, Math.round(v * kx)))) as [number, number];
    const [y0, y1] = [t.py, t.py + src.tileSize].map((v) => Math.min(g.height, Math.max(0, Math.round(v * ky)))) as [number, number];
    for (let y = y0; y < y1; y++) px.fill(UNKNOWN, y * g.width + x0, y * g.width + x1);
  });
  return { ...got, holed: true };
}

/** Where the wider grid lies on the job's own, in that one's pixels. */
function placeOf(wide: Grid, g: Grid) {
  const [mx, my] = [(g.east - g.west) / g.width, (g.north - g.south) / g.height];
  return { left: (wide.west - g.west) / mx, top: (g.north - wide.north) / my, px: (wide.east - wide.west) / wide.width / mx, py: (wide.north - wide.south) / wide.height / my };
}

interface Layer {
  layer: SeenLayer;
  newest: Scan;
  /** The newest scan of the wider area; null too when it didn't load. */
  around: Scan | null;
  /** One of its wider pictures didn't load. */
  missed: boolean;
  /** In pixels of the job's grid. */
  perMin: Motion | null;
  echoes: boolean;
}

/** So long the estimate waits for its wider pictures. Without them it's striped where they'd be needed. */
const WIDE_WAIT_MS = 6_000;
/** After this long without the ring one picture of it all is asked for as well, and the first of the two is taken: a slow server has the whole time for either. */
const RING_ALONE_MS = 3_000;
/** With more km to a pixel than this the small cores of storms get lost between two of them, and the map's own scans tell their motion better. */
const FINE_KM = 2.1;

/** One radar's scans and the motion between them, or null when they didn't load. */
async function follow(layer: SeenLayer, job: NowcastJob, wide: Grid | null, signal: AbortSignal): Promise<Layer | null> {
  const g = job.grid;
  let missed = false;
  const wider = async (src: NowcastSource) => {
    if (!wide) return null;
    const scan = await within(WIDE_WAIT_MS, signal, (s) => ringOrWhole(src, wide, s));
    missed ||= !scan || scan.holed;
    return scan;
  };
  const near = (src: NowcastSource) => draw(src, g, job.tilesAt, signal, false, job.view);
  // The motion comes from the wider pictures as long as those are fine enough: a town's worth of rain says little about it.
  const byWide = !!wide && kmPerPixel(wide) <= FINE_KM;
  const [newest, around, before] = await Promise.all([near(layer.newer), wider(layer.newer), byWide ? wider(layer.older) : null]);
  if (!newest) return null;
  const measure = (older: Scan, newer: Scan, on: Grid) => {
    const m = motionField(older.echoes, newer.echoes, on.width, on.height, motionFactor(on), { pixelKm: kmPerPixel(on) });
    return m && { ...m, u: m.u.map((x) => x / layer.gapMin), v: m.v.map((x) => x / layer.gapMin) };
  };
  const measureWide = (older: Scan | null) => {
    if (!wide || !around || !older) return null;
    const place = placeOf(wide, g);
    const own = { x: -place.left / place.px, y: -place.top / place.py, w: g.width / place.px, h: g.height / place.py };
    const m = motionAround(older.echoes, around.echoes, wide.width, wide.height, own, motionFactor(wide), { pixelKm: kmPerPixel(wide) });
    return m && motionOn({ ...m, u: m.u.map((x) => x / layer.gapMin), v: m.v.map((x) => x / layer.gapMin) }, place);
  };
  let perMin: Motion | null;
  if (around && before) perMin = measureWide(before);
  else {
    const older = await near(layer.older);
    if (!older) return null;
    // Too little rain on the map itself to go by: there may be more around it.
    perMin = measure(older, newest, g) ?? (around && echoCover(around.echoes) > 0 ? measureWide(await wider(layer.older)) : null);
  }
  const wet = (s: Scan, on: Grid) => echoCover(s.whole ? echoIntensity(s.picture.data, on.width, on.height) : s.echoes) > 0;
  return { layer, newest, around, missed, perMin, echoes: wet(newest, g) || (!!wide && !!around && wet(around, wide)) };
}

/** The wider area of the job before. */
let lastWide: Grid | null = null;

/** A radar layer's address, whatever the scan. */
const layerOf = (src: NowcastSource) => src.template.replace(/([?&]time=)[^&]*/, "$1");
/** The view the newest estimate is for, with the zoom of its tiles and the layers it has them of: the map has loaded those, and so has the estimate. */
let onMap: { view: NowcastJob["view"]; z: number; layers: string[]; at: number } | null = null;
/** There's a new estimate with every scan. An older one is of a map that shows something else by now, and those tiles would be loaded for nothing else. */
const ON_MAP_MS = 5 * 60_000;

async function run(job: NowcastJob, signal: AbortSignal): Promise<NowcastResponse> {
  const g = job.grid;
  onMap = job.tilesAt === null ? null : { view: job.view, z: job.tilesAt, layers: job.layers.map((l) => layerOf(l.newer)), at: Date.now() };
  const wide = (lastWide = wideGrid(job.view, g, lastWide));
  const failed = { id: job.id, ok: false, gap: "failed" } as const;
  const drawn = await Promise.all(job.layers.map((layer) => follow(layer, job, wide, signal)));
  const layers = drawn.filter((l) => l !== null);
  const without = job.layers.filter((_, i) => !drawn[i]).map((l) => l.id);
  // Canada's composite sees both sides of the line where NOAA's picture ends. Measured on each side alone, that
  // line stands still and holds the rain beside it back: a gap opens there. So one motion moves both.
  const both = layers.find((l) => l.newest.whole && l.perMin)?.perMin;
  if (both) for (const l of layers) if (l.layer.id === "loop") l.perMin = both;
  if (!layers.length) return failed;
  const wet = layers.filter((l) => l.echoes);
  // Where it looked past the map: only there it knows what comes.
  const seen = layers.filter((l) => !wide || l.around);
  // What didn't load could have rain in it: that's no dry map, whether it's on the map or on its way there.
  if (!wet.length) return without.length || seen.length < layers.length || layers.some((l) => l.newest.holed || l.around?.holed) ? failed : { id: job.id, ok: false, gap: "dry" };
  const leading = wet.find((l) => l.perMin)?.perMin;
  if (!leading) return layers.some((l) => l.missed || l.newest.holed) ? failed : { id: job.id, ok: false, gap: "few" };
  const canvas = new OffscreenCanvas(g.width, g.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return failed;
  const frames: { lead: number; image: Blob; unknown: number }[] = [];
  const wanted = new Set(job.leads);
  const steps = Math.round(Math.max(...job.leads) / NOWCAST_STEP_MIN);
  // The lowest picture says where nobody can tell; every radar's echoes are laid over that.
  const sight = sightOf(layers.map((l) => l.layer.sees));
  const blind = unseen(g, sight);
  const lowest = wet.at(-1)!;
  markUnseen(lowest.newest.picture.data, blind);
  if (wide && lowest.around) markUnseen(lowest.around.picture.data, unseen(wide, sightOf(seen.map((l) => l.layer.sees))));
  // A few echoes at the edge of another radar move with the rest.
  const runs = wet.map((l) => {
    const around: Around | null = wide && l.around && { rgba: l.around.picture.data, w: wide.width, h: wide.height, ...placeOf(wide, g) };
    return advectFrames(l.newest.picture.data, g.width, g.height, l.perMin ?? leading, steps, NOWCAST_STEP_MIN, (s) => leadFade(s * NOWCAST_STEP_MIN), {
      before: l.layer.behindMin,
      around,
      outside: l === lowest ? UNKNOWN : 0,
    });
  });
  for (let step = 1; step <= steps; step++) {
    const parts = runs.map((r) => r.next().value as Uint8ClampedArray<ArrayBuffer>);
    if (signal.aborted || job.id !== current) throw new DOMException("Superseded", "AbortError");
    const lead = step * NOWCAST_STEP_MIN;
    if (!wanted.has(lead)) continue;
    const picture = parts.at(-1)!;
    for (const over of parts.slice(0, -1).reverse()) layOver(picture, over);
    leaveUnseen(picture, blind);
    const unknown = hatch(picture, g.width, g.height, VIEW_MARGIN / (1 + 2 * VIEW_MARGIN));
    ctx.putImageData(new ImageData(picture, g.width, g.height), 0, 0);
    frames.push({ lead, image: await canvas.convertToBlob({ type: "image/png" }), unknown });
  }
  return { id: job.id, ok: true, frames, without };
}

/** The small pictures readings were made from, by address. NOAA lets a browser keep them two minutes, and the newest one is the older one a quarter of an hour later. */
const small = new Map<string, Scan>();
const KEEP = 8;

/** A picture of the grid from the tiles the map has loaded anyway, and pictures of what they leave out; null where that can't be done. */
async function fromTheMap(src: NowcastSource, g: Grid, worth: Worth, signal: AbortSignal): Promise<OffscreenCanvas | null> {
  if (!onMap || Date.now() - onMap.at > ON_MAP_MS) return null;
  const plan = onMap.layers.includes(layerOf(src)) && src.template.includes("{bbox-epsg-3857}") && scaleOf(src.template) !== "canada" && fromMap(g, src, onMap, worth);
  if (!plan) return null;
  const { cover, strips } = plan;
  const sheet = sheetOf(cover, src.tileSize, g);
  if (!sheet) return null;
  const [tiles, beside] = await Promise.all([Promise.all(cover.tiles.map((t) => bitmap(wmsTileUrl(src.template, t), signal))), Promise.all(strips.map((s) => bitmap(wmsUrl(src.template, s), signal)))]);
  const all = [...tiles, ...beside];
  try {
    // A hole would read as no rain.
    if (!all.every(Boolean)) return null;
    const mosaic = new OffscreenCanvas(sheet.width, sheet.height);
    const canvas = new OffscreenCanvas(g.width, g.height);
    const [mctx, ctx] = [mosaic.getContext("2d"), canvas.getContext("2d", { willReadFrequently: true })];
    if (!mctx || !ctx) return null;
    mctx.imageSmoothingEnabled = ctx.imageSmoothingEnabled = false;
    sheet.at.forEach(([x, y], i) => mctx.drawImage(tiles[i]!, x, y, src.tileSize, src.tileSize));
    ctx.drawImage(mosaic, ...sheet.on);
    strips.forEach((s, i) => {
      ctx.clearRect(s.x, s.y, s.width, s.height);
      ctx.drawImage(beside[i]!, s.x, s.y, s.width, s.height);
    });
    return canvas;
  } finally {
    for (const bmp of all) bmp?.close();
  }
}

/** The wider picture has the map in its middle: only the ring around that is loaded. */
const FOR_RING: Worth = { strips: 4, missing: 0.85 };
/** Puts it together, where it can be, under the address of the whole one: from there it's taken like one that was loaded, now and as the older scan later. False where it can't. */
async function ringAround(src: NowcastSource, wide: Grid, signal: AbortSignal): Promise<boolean> {
  const url = wmsUrl(src.template, wide);
  if (wides.has(url)) return true;
  const picture = isFixed(url) && (await fromTheMap(src, wide, FOR_RING, signal));
  if (!picture) return false;
  keepWide(url, await picture.convertToBlob({ type: "image/png" }));
  return true;
}

/** The wider picture, from the ring or as one, whichever is there first. */
async function ringOrWhole(src: NowcastSource, wide: Grid, signal: AbortSignal): Promise<Scan | null> {
  const whole = () => draw(src, wide, null, signal, true);
  // A device short of memory can fail at putting it together: then it's the whole one as well.
  const ring = ringAround(src, wide, signal).catch((err: unknown) => {
    if (signal.aborted) throw err;
    return false;
  });
  const alone = await Promise.race([ring, pause(RING_ALONE_MS, signal).then(() => null)]);
  if (alone !== null) return whole();
  const some = async (scan: Promise<Scan | null>) => (await scan) ?? Promise.reject(new Error("No picture"));
  return Promise.any([some(ring.then((done) => (done ? whole() : null))), some(whole())]).catch(() => null);
}

/** What `load` brings within `ms`, else null: it's called off then. Only the job's own end is an error. */
async function within<T>(ms: number, signal: AbortSignal, load: (signal: AbortSignal) => Promise<T | null>): Promise<T | null> {
  const late = new AbortController();
  const stop = () => late.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, ms);
  try {
    return await load(late.signal);
  } catch (err) {
    if (signal.aborted) throw err;
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    // What it still has under way nobody waits for any more.
    stop();
  }
}

async function readable(src: NowcastSource, g: Grid, signal: AbortSignal): Promise<Scan | null> {
  const key = `${src.template}|${g.west}|${g.north}`;
  const scan = small.get(key) ?? (await draw(src, g, null, signal));
  if (!scan) return null;
  // One with holes is asked for again.
  if (scan.marks && scan.holed) return scan;
  small.set(key, scan);
  if (small.size > KEEP) small.delete(small.keys().next().value!);
  return scan;
}

async function read(job: ReadingJob, signal: AbortSignal): Promise<ReadingResponse> {
  const g = readingGrid(job.lat, job.lon);
  const [older, newer] = await Promise.all([job.older && readable(job.older, g, signal), readable(job.newer, g, signal)]);
  if (older === null || !newer) return { id: job.id, reading: null };
  const m = older && job.gapMin ? motionField(older.echoes, newer.echoes, g.width, g.height, motionFactor(g), { pixelKm: kmPerPixel(g) }) : null;
  const perMin = m && { ...m, u: m.u.map((x) => x / job.gapMin!), v: m.v.map((x) => x / job.gapMin!) };
  // Its server has a picture for every tile: one that's missing would read as dry.
  if (newer.marks && (newer.holed || older?.holed)) return { id: job.id, reading: null };
  const reading = readPicture(dbzOf(newer.picture.data), g.width, perMin);
  return { id: job.id, reading: newer.marks ? { ...reading, unseen: unseenAround(newer.marks, g.width) } : reading };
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
