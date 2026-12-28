/// <reference lib="webworker" />
/**
 * Decodes NEXRAD files off the main thread: fetch → bzip2 (as it arrives: volume.ts) → the compact
 * sweep (Level II velocity dealiased when asked), plus a colour per raw level. The map draws it on the GPU
 * (sweep-layer.ts) and the cursor readout reads exact gate values from it. Products worked out from a
 * volume (storm-relative velocity, NROT, debris: derive.ts) and max value trails (trail.ts) are made
 * here too, so the page never waits on them. A velocity picture is sent as soon as it's there, and so are the
 * parts of a cut for a radar layer; when the weather service's folds (guide.ts) then change them, once more.
 */
import { DECODED_SCALES } from "../scales";
import { bringGuide, cutParts, deriveLevel2, guideComes, guideCompared, guideDecides, guideHelps, unfoldedVelocity, type TdsMark } from "./derive";
import { parseLevel3 } from "./level3";
import type { DecodeRequest, DecodeResponse, PartsResponse, PatternResponse, TrailResponse, VolumeResponse } from "./protocol";
import type { Sweep } from "./sweep";
import { sweepColors } from "./sweep-colors";
import { maxTrails } from "./trail";
import { sectorOf } from "./sector";
import { VolumeShelf, type RadarVolume, type Site } from "./volume";
import { WARM_UP, WhenIdle } from "./warm-up";

declare const self: DedicatedWorkerGlobalScope;

/** Recent Level II volumes, each downloaded only as far as it was needed, so changing tilt or moment doesn't start again. */
const shelf = new VolumeShelf();

async function fetchBytes(url: string, init?: RequestInit): Promise<Uint8Array> {
  const res = await fetch(url, init);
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

/** Does what's asked and answers. True once a Level II picture is out (velocity may come next); what may still change it later goes on by itself. */
async function work(req: DecodeRequest): Promise<boolean> {
  if (req.kind === "l2volume") {
    try {
      // Pieces of a live volume may wait for other downloads; the archive's whole files go the usual way.
      const later = (url: string) => fetchBytes(url, { priority: "low" });
      const r = req.toward && req.live ? await sectorOf(req.urls, later, req.moment, req.toward) : await (req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!)).all(req.moment, req.site, req.also);
      const buffers = r.sweeps.flatMap(buffersOf);
      self.postMessage({ id: req.id, ok: true, sweeps: r.sweeps, complete: r.complete } satisfies VolumeResponse, buffers as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies VolumeResponse);
    }
    return false;
  }
  if (req.kind === "l2parts") {
    const volume = req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!);
    if (!req.patient) shelf.look(volume);
    const parts = async (): Promise<PartsResponse> => {
      try {
        const { cut, cuts, complete } = await cutParts(volume, req.angle, req.parts, req.site);
        return { id: req.id, ok: true, cut, cuts, complete: complete || !req.live };
      } catch (err) {
        return { id: req.id, ok: false, error: String((err as Error)?.message ?? err) };
      }
    };
    const post = (r: PartsResponse) => {
      const cut = r.ok ? r.cut : null;
      const sweeps = cut ? [cut.REF, cut.VEL, cut.RHO, cut.ZDR].filter((s) => !!s) : [];
      self.postMessage(r, [...sweeps.flatMap(buffersOf), ...(cut?.ROT ? [cut.ROT.buffer] : [])] as Transferable[]);
    };
    const wind = req.parts.includes("VEL") || req.parts.includes("ROT") ? { volume, url: req.urls[0]!, angle: req.angle, at: { site: req.site, live: req.live } } : null;
    await twice(wind, !!req.patient, parts, (r) => r.cut?.VEL, post);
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
  const wind = req.kind !== "l3" && (req.moment === "VEL" || req.derive) && (req.dealias || (req.derive && req.derive.kind !== "srv")) ? { volume: volumeOf(req), url: req.kind === "l2" ? req.url : req.urls[0]!, angle: req.angle, at: { site: siteOf(req), live: req.kind === "l2chunks" } } : null;
  const first = await twice(wind, req.kind !== "l3" && !!req.patient, () => answer(req), (r) => r.sweep, send);
  return first.ok && req.kind !== "l3";
}

/** An unfolded wind, whose folds the weather service may know better once its file is there. */
interface Wind {
  volume: RadarVolume;
  /** The volume's address, or its first chunk's. */
  url: string;
  angle: number;
  at: { site?: Site; live: boolean };
}

/**
 * Makes an answer and posts it; once more, when there's a wind in it and the weather service's folds change that. An
 * answer that nobody looks at yet (`patient`) waits a moment for them, and so does one that needs them.
 */
async function twice<R extends DecodeResponse | PartsResponse>(wind: Wind | null, patient: boolean, make: () => Promise<R>, sweepOf: (r: Extract<R, { ok: true }>) => Sweep | undefined, post: (r: R | Nothing) => void): Promise<R> {
  if (!wind) {
    const only = await make();
    post(only);
    return only;
  }
  idle.drop();
  const { volume, url, angle, at } = wind;
  const first = await volume.use(async () => {
    const ahead = await guideDecides(volume, url, angle).catch(() => null);
    if (ahead || patient || (await guideHelps(volume, url, angle, at.site).catch(() => false))) await patience(bringGuide(volume, url, angle, { ...at, ahead }), unfoldedVelocity(volume, angle, at.site));
    return make();
  });
  const seen = first.ok && (first.complete || !at.live) ? sweepOf(first as Extract<R, { ok: true }>) : undefined;
  const more = guideComes(volume, url, angle, seen ?? null);
  const unchecked = () => !guideCompared(volume, angle);
  post(more ? { ...first, more } : seen && unchecked() ? { ...first, unchecked: true } : first);
  if (more)
    void bringGuide(volume, url, angle, at).catch(() => false).then(async (changes) => {
      const second = changes ? await make() : null;
      post(second?.ok ? { ...second, later: true } : { id: first.id, ok: false, error: "No other folds", later: true, unchecked: unchecked() });
    });
  return first;
}
type Nothing = { id: number; ok: false; error: string; later: true; unchecked: boolean };

type PictureRequest = Extract<DecodeRequest, { kind: "l3" | "l2" | "l2chunks" }>;
type VolumeRequest = Exclude<PictureRequest, { kind: "l3" }>;

function volumeOf(req: VolumeRequest): RadarVolume {
  const volume = req.kind === "l2chunks" ? shelf.live(req.urls) : shelf.file(req.url);
  if (!req.patient) shelf.look(volume);
  return volume;
}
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
