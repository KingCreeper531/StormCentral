/// <reference lib="webworker" />
/**
 * Decodes NEXRAD files off the main thread: fetch → bzip2 (as it arrives: volume.ts) → the compact
 * sweep (Level II velocity dealiased when asked), plus a colour per raw level. The map draws it on the GPU
 * (sweep-layer.ts) and the cursor readout reads exact gate values from it. Products worked out from a
 * volume (storm-relative velocity, NROT, debris: derive.ts) and max value trails (trail.ts) are made
 * here too, so the page never waits on them. A velocity picture is sent as soon as it's there; when the
 * weather service's folds (guide.ts) then change it, it's sent once more.
 */
import { DECODED_SCALES } from "../scales";
import { bringGuide, cutParts, deriveLevel2, guideComes, guideDecides, guideHelps, unfoldedVelocity, type TdsMark } from "./derive";
import { parseLevel3 } from "./level3";
import type { DecodeRequest, DecodeResponse, PartsResponse, PatternResponse, TrailResponse, VolumeResponse } from "./protocol";
import { sweepColors, type Sweep } from "./sweep";
import { maxTrails } from "./trail";
import { VolumeShelf } from "./volume";
import { WARM_UP, WhenIdle } from "./warm-up";

declare const self: DedicatedWorkerGlobalScope;

/** Recent Level II volumes, each downloaded only as far as it was needed, so changing tilt or moment doesn't start again. */
const shelf = new VolumeShelf();

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** A sweep's arrays, moved to the main thread rather than copied. */
const buffersOf = (s: Sweep) => [s.data.buffer, s.azStart.buffer, s.azWidth.buffer, s.table.buffer, ...(s.nyquist ? [s.nyquist.buffer] : [])];

/** Unfolding a tilt once before anyone asks (warm-up.ts). Not where people save data, and with it power. */
const idle = new WhenIdle((navigator as { connection?: { saveData?: boolean } }).connection?.saveData ? [] : WARM_UP);

/** The pictures somebody is waiting for. One that nobody looks at yet starts after them: it would take its turns in between. */
const awaited = new Set<Promise<unknown>>();

self.onmessage = async (e: MessageEvent<DecodeRequest>) => {
  idle.begin();
  let shown = false;
  try {
    if ("patient" in e.data && e.data.patient) await Promise.allSettled(awaited);
    const job = work(e.data);
    if ("angle" in e.data && !("patient" in e.data)) awaited.add(job);
    shown = await job.finally(() => awaited.delete(job));
  } finally {
    idle.end(shown);
  }
};

/** Does what's asked and answers. True once a picture is out; what may still change it later goes on by itself. */
async function work(req: DecodeRequest): Promise<boolean> {
  if (req.kind === "l2volume") {
    try {
      const r = await (req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!)).all(req.moment, req.site);
      const buffers = r.sweeps.flatMap(buffersOf);
      self.postMessage({ id: req.id, ok: true, sweeps: r.sweeps, complete: r.complete } satisfies VolumeResponse, buffers as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies VolumeResponse);
    }
    return false;
  }
  if (req.kind === "l2parts") {
    try {
      const { cut, cuts, complete } = await cutParts(req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!), req.angle, req.parts, req.site);
      const sweeps = cut ? [cut.REF, cut.VEL, cut.RHO, cut.ZDR].filter((s) => !!s) : [];
      self.postMessage({ id: req.id, ok: true, cut, cuts, complete: complete || !req.live } satisfies PartsResponse, [...sweeps.flatMap(buffersOf), ...(cut?.ROT ? [cut.ROT.buffer] : [])] as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies PartsResponse);
    }
    return false;
  }
  if (req.kind === "l2pattern") {
    try {
      const { vcp } = await (req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!)).tilt("REF", null);
      self.postMessage({ id: req.id, ok: true, vcp } satisfies PatternResponse);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies PatternResponse);
    }
    return false;
  }
  if (req.kind === "trail") {
    try {
      const sweeps = maxTrails(req.sweeps, req.signed);
      const colors = sweeps.map((s) => sweepColors(s, req.scale));
      self.postMessage({ id: req.id, ok: true, sweeps, colors } satisfies TrailResponse, [...sweeps.flatMap(buffersOf), ...colors.map((c) => c.buffer)] as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies TrailResponse);
    }
    return false;
  }
  // Whose folds the weather service may know better, once its file is there.
  const wind = req.kind !== "l3" && (req.moment === "VEL" || req.derive) && (req.dealias || (req.derive && req.derive.kind !== "srv")) ? { volume: volumeOf(req), url: req.kind === "l2" ? req.url : req.urls[0]!, at: { site: siteOf(req), live: req.kind === "l2chunks" } } : null;
  if (wind) idle.drop();
  const picture = async () => {
    if (wind && req.kind !== "l3") {
      const ahead = await guideDecides(wind.volume, wind.url, req.angle).catch(() => null);
      if (ahead || req.patient || (await guideHelps(wind.volume, wind.url, req.angle, wind.at.site).catch(() => false))) await patience(bringGuide(wind.volume, wind.url, req.angle, { ...wind.at, ahead }), unfoldedVelocity(wind.volume, req.angle, wind.at.site));
    }
    return answer(req);
  };
  const first = await (wind ? wind.volume.use(picture) : picture());
  const more = !!wind && req.kind !== "l3" && first.ok && guideComes(wind.volume, wind.url, req.angle, first.complete || !wind.at.live ? first.sweep : null);
  send(more ? { ...first, more } : first);
  if (more) void bringGuide(wind.volume, wind.url, req.angle, wind.at).catch(() => false).then(async (changes) => {
    const second = changes ? await answer(req) : null;
    send(second?.ok ? { ...second, later: true } : { id: req.id, ok: false, error: "No other folds", later: true });
  });
  return first.ok;
}

type PictureRequest = Extract<DecodeRequest, { kind: "l3" | "l2" | "l2chunks" }>;
type VolumeRequest = Exclude<PictureRequest, { kind: "l3" }>;

const volumeOf = (req: VolumeRequest) => (req.kind === "l2chunks" ? shelf.live(req.urls) : shelf.file(req.url));
const siteOf = (req: VolumeRequest) => (req.kind === "l2" ? req.site : undefined);

/** A picture that nobody looks at yet, or one that needs its guide, waits this long (ms) for it once the scan is there, so that it doesn't change later. */
const PATIENCE = 1500;
const patience = (guide: Promise<unknown>, scan: Promise<unknown>) =>
  Promise.race([guide.catch(() => null), scan.catch(() => null).then(() => new Promise((done) => setTimeout(done, PATIENCE)))]);

const send = (r: DecodeResponse) => self.postMessage(r, r.ok ? ([...buffersOf(r.sweep), r.colors.buffer] as Transferable[]) : []);

async function answer(req: PictureRequest): Promise<DecodeResponse> {
  try {
    let sweep: Sweep | null;
    let cuts: number[] = [];
    let complete = true;
    let marks: TdsMark[] | undefined;
    if (req.kind === "l3") {
      sweep = parseLevel3(await fetchBytes(req.url));
    } else {
      const volume = volumeOf(req);
      const site = siteOf(req);
      let error = "No such cut in this volume";
      if (req.derive) {
        const r = await deriveLevel2(volume, req.kind === "l2" ? req.url : `${req.urls[0]}|${req.urls.length}`, req.angle, req.derive, { site, dealias: req.dealias });
        ({ sweep, complete, cuts, marks } = r);
        error = r.error ?? error;
      } else if (req.dealias && req.moment === "VEL") {
        ({ sweep, complete, cuts } = await unfoldedVelocity(volume, req.angle, site));
      } else {
        const r = await volume.tilt(req.moment, req.angle, site);
        ({ sweep, complete } = r);
        cuts = r.cuts.map((c) => c.angle);
      }
      if (!sweep) return { id: req.id, ok: false, error, empty: true, cuts };
    }
    return { id: req.id, ok: true, sweep, colors: sweepColors(sweep, DECODED_SCALES[req.scale]), cuts, complete, ...(marks && { marks }) };
  } catch (err) {
    return { id: req.id, ok: false, error: String((err as Error)?.message ?? err) };
  }
}
