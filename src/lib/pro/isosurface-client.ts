"use client";
/**
 * Main-thread side of the 3D view's surfaces and points: one worker
 * (isosurface.worker.ts) that keeps the volumes it was sent and builds the
 * shells or the points on request.
 */
import type { SurfaceJob, SurfaceRequest, SurfaceSet } from "./isosurface";
import { keepingWorker, type KeptVolume } from "./keeping-worker";
import type { StormLook, StormScan } from "./volume-over-map";
import type { VolumeOptions, VolumePoints } from "./volume3d";

export type SurfaceVolume = KeptVolume;

// A classic worker, like the decoders (Turbopack's worker bootstrap loads its chunks with importScripts).
const ask = keepingWorker<SurfaceJob, SurfaceSet | VolumePoints | StormScan | null>(() => new Worker(new URL("./isosurface.worker.ts", import.meta.url)), "The surface builder");

const make = (ref: SurfaceVolume, vel: SurfaceVolume | null, make: SurfaceJob["make"]) => ask([ref, ...(vel ? [vel] : [])], { ref: ref.key, vel: vel?.key ?? null, make });

/** The shells for a request, from the reflectivity volume (and the velocity one, for velocity shells). */
export const buildSurfacesOffThread = (ref: SurfaceVolume, vel: SurfaceVolume | null, req: SurfaceRequest) => make(ref, vel, { surfaces: req }) as Promise<SurfaceSet>;

/** The storm around a spot, ready to stand over the map; null when there's no echo. */
export const stormScanOffThread = (ref: SurfaceVolume, o: VolumeOptions & StormLook) => make(ref, null, { storm: o }) as Promise<StormScan | null>;

/** The volume's points. Where the worker can't, they're made here. */
export async function volumePointsOffThread(ref: SurfaceVolume, o: VolumeOptions): Promise<VolumePoints> {
  try {
    return (await make(ref, null, { points: o })) as VolumePoints;
  } catch {
    const { volumePoints } = await import("./volume-points");
    return volumePoints(ref.sweeps, o);
  }
}
