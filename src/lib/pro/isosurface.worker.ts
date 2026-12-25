/// <reference lib="webworker" />
/**
 * Builds the 3D view's shaded surfaces (lib/pro/isosurface) and its points
 * (lib/pro/volume-points) off the main thread. Volumes are sent once and kept here by key, so moving a threshold
 * only sends the request. Velocity is unfolded once, as it arrives, all tilts together.
 */
import { buildSurfaces, surfaceBuffers, type SurfaceMessage, type SurfaceReply } from "./isosurface";
import { unfoldVolume } from "./nexrad/dealias";
import type { Sweep } from "./nexrad/sweep";
import { stormScan } from "./volume-over-map";
import { volumePoints } from "./volume-points";

declare const self: DedicatedWorkerGlobalScope;

/** Reflectivity and velocity of the newest volume, and the one before: tens of megabytes each. */
const volumes = new Map<string, Sweep[]>();
const MAX_VOLUMES = 3;

self.onmessage = (e: MessageEvent<SurfaceMessage>) => {
  const m = e.data;
  for (const v of m.volumes) {
    volumes.delete(v.key);
    volumes.set(v.key, v.key === m.job.vel ? unfoldVolume(v.sweeps) : v.sweeps);
    while (volumes.size > MAX_VOLUMES) volumes.delete(volumes.keys().next().value!);
  }
  const { make } = m.job;
  const ref = volumes.get(m.job.ref);
  const vel = m.job.vel ? volumes.get(m.job.vel) : null;
  if (!ref || (m.job.vel && !vel)) {
    self.postMessage({ id: m.id, ok: false, error: "volume not here", missing: true } satisfies SurfaceReply);
    return;
  }
  try {
    if ("storm" in make) {
      const made = stormScan(ref, make.storm);
      self.postMessage({ id: m.id, ok: true, made } satisfies SurfaceReply, made ? [made.positions, made.colors, made.sizes, made.values, made.looks].map((a) => a.buffer as ArrayBuffer) : []);
    } else if ("points" in make) {
      const made = volumePoints(ref, make.points);
      self.postMessage({ id: m.id, ok: true, made } satisfies SurfaceReply, [made.positions, made.colors, made.sizes, made.values].map((a) => a.buffer as ArrayBuffer));
    } else {
      const made = buildSurfaces(ref, vel ?? null, make.surfaces);
      self.postMessage({ id: m.id, ok: true, made } satisfies SurfaceReply, surfaceBuffers(made));
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies SurfaceReply);
  }
};
