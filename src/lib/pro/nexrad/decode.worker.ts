/// <reference lib="webworker" />
/**
 * Decodes NEXRAD files off the main thread: fetch → bzip2 (as it arrives: volume.ts) → the compact
 * sweep (Level II velocity dealiased when asked), plus a colour per raw level. The map draws it on the GPU
 * (sweep-layer.ts) and the cursor readout reads exact gate values from it. Products worked out from a
 * volume (storm-relative velocity, NROT, debris: derive.ts) and max value trails (trail.ts) are made
 * here too, so the page never waits on them.
 */
import { DECODED_SCALES } from "../scales";
import { dealiasSweep } from "./dealias";
import { cutParts, deriveLevel2, type TdsMark } from "./derive";
import { parseLevel3 } from "./level3";
import type { DecodeRequest, DecodeResponse, PartsResponse, PatternResponse, TrailResponse, VolumeResponse } from "./protocol";
import { sweepColors, type Sweep } from "./sweep";
import { maxTrails } from "./trail";
import { VolumeShelf } from "./volume";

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

self.onmessage = async (e: MessageEvent<DecodeRequest>) => {
  const req = e.data;
  if (req.kind === "l2volume") {
    try {
      const r = await (req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!)).all(req.moment, req.site);
      const buffers = r.sweeps.flatMap(buffersOf);
      self.postMessage({ id: req.id, ok: true, sweeps: r.sweeps, complete: r.complete } satisfies VolumeResponse, buffers as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies VolumeResponse);
    }
    return;
  }
  if (req.kind === "l2parts") {
    try {
      const { cut, cuts, complete } = await cutParts(req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!), req.angle, req.parts, req.site);
      const sweeps = cut ? [cut.REF, cut.VEL, cut.RHO, cut.ZDR].filter((s) => !!s) : [];
      self.postMessage({ id: req.id, ok: true, cut, cuts, complete: complete || !req.live } satisfies PartsResponse, [...sweeps.flatMap(buffersOf), ...(cut?.ROT ? [cut.ROT.buffer] : [])] as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies PartsResponse);
    }
    return;
  }
  if (req.kind === "l2pattern") {
    try {
      const { vcp } = await (req.live ? shelf.live(req.urls) : shelf.file(req.urls[0]!)).tilt("REF", null);
      self.postMessage({ id: req.id, ok: true, vcp } satisfies PatternResponse);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies PatternResponse);
    }
    return;
  }
  if (req.kind === "trail") {
    try {
      const sweeps = maxTrails(req.sweeps, req.signed);
      const colors = sweeps.map((s) => sweepColors(s, req.scale));
      self.postMessage({ id: req.id, ok: true, sweeps, colors } satisfies TrailResponse, [...sweeps.flatMap(buffersOf), ...colors.map((c) => c.buffer)] as Transferable[]);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies TrailResponse);
    }
    return;
  }
  try {
    let sweep: Sweep | null;
    let cuts: number[] = [];
    let complete = true;
    let marks: TdsMark[] | undefined;
    if (req.kind === "l3") {
      sweep = parseLevel3(await fetchBytes(req.url));
    } else {
      const volume = req.kind === "l2chunks" ? shelf.live(req.urls) : shelf.file(req.url);
      const site = req.kind === "l2" ? req.site : undefined;
      let error = "No such cut in this volume";
      if (req.derive) {
        const r = await deriveLevel2(volume, req.kind === "l2" ? req.url : `${req.urls[0]}|${req.urls.length}`, req.angle, req.derive, { site, dealias: req.dealias });
        ({ sweep, complete, cuts, marks } = r);
        error = r.error ?? error;
      } else {
        const r = await volume.tilt(req.moment, req.angle, site);
        sweep = r.sweep && req.dealias && req.moment === "VEL" ? dealiasSweep(r.sweep) : r.sweep;
        complete = r.complete;
        cuts = r.cuts.map((c) => c.angle);
      }
      if (!sweep) {
        self.postMessage({ id: req.id, ok: false, error, empty: true, cuts } satisfies DecodeResponse);
        return;
      }
    }
    const colors = sweepColors(sweep, DECODED_SCALES[req.scale]);
    const msg: DecodeResponse = { id: req.id, ok: true, sweep, colors, cuts, complete, ...(marks && { marks }) };
    self.postMessage(msg, [...buffersOf(sweep), colors.buffer] as Transferable[]);
  } catch (err) {
    self.postMessage({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies DecodeResponse);
  }
};
