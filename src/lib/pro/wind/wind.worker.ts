/// <reference lib="webworker" />
/**
 * Works out the wind inside a storm (storm-wind.ts) off the main thread, and
 * apart from the shaded surfaces: it takes a second or more. Volumes are sent
 * once and kept by key, their winds unfolded.
 */
import { unfoldVolume } from "../nexrad/dealias";
import type { Sweep } from "../nexrad/sweep";
import { shellBuffers, stormWind, windShells, type WindMade, type WindMessage, type WindReply } from "./storm-wind";

declare const self: DedicatedWorkerGlobalScope;

/** Two radars' reflectivity and winds: some ten megabytes each. */
const MAX_VOLUMES = 4;
const volumes = new Map<string, Sweep[]>();

class Missing extends Error {}

function make({ job }: WindMessage): { made: WindMade; hand: ArrayBuffer[] } {
  if ("wind" in job) {
    const shells = windShells(job.wind, job.ms);
    return { made: { shells }, hand: shellBuffers(shells) };
  }
  const wind = stormWind(job.solve, (key) => {
    const v = volumes.get(key);
    if (!v) throw new Missing(key);
    return v;
  });
  const hand = wind ? [wind.east, wind.north, wind.up].flatMap((v) => (v ? [v.buffer as ArrayBuffer] : [])) : [];
  return { made: { wind }, hand };
}

self.onmessage = (e: MessageEvent<WindMessage>) => {
  const m = e.data;
  try {
    const unfold = new Set("solve" in m.job ? m.job.solve.radars.map((r) => r.vel) : []);
    for (const v of m.volumes) {
      volumes.delete(v.key);
      volumes.set(v.key, unfold.has(v.key) ? unfoldVolume(v.sweeps) : v.sweeps);
      while (volumes.size > MAX_VOLUMES) volumes.delete(volumes.keys().next().value!);
    }
    const { made, hand } = make(m);
    self.postMessage({ id: m.id, ok: true, made } satisfies WindReply, hand);
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String((err as Error)?.message ?? err), ...(err instanceof Missing && { missing: true }) } satisfies WindReply);
  }
};
