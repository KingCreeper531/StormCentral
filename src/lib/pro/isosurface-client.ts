"use client";
/**
 * Main-thread side of the 3D view's surfaces and points: one worker
 * (isosurface.worker.ts) that keeps the volumes it was sent and builds the
 * shells or the points on request.
 */
import type { SurfaceMessage, SurfaceReply, SurfaceRequest, SurfaceSet } from "./isosurface";
import type { Sweep } from "./nexrad/sweep";
import type { VolumeOptions, VolumePoints } from "./volume3d";

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (r: SurfaceReply) => void>();
/** Volumes the worker was sent (it may have let some go since: it says so, and they're sent again). */
const sent = new Set<string>();
/** The worker holds tens of megabytes of volumes: unused this long, it goes (the next request starts another). */
const REST_MS = 3 * 60_000;
let rest: ReturnType<typeof setTimeout> | undefined;

function reset(error: string) {
  for (const [id, resolve] of waiting) resolve({ id, ok: false, error });
  waiting.clear();
  sent.clear();
  worker?.terminate();
  worker = null;
}

function post(m: Omit<SurfaceMessage, "id">): Promise<SurfaceReply> {
  if (!worker) {
    // A classic worker, like the decoders (Turbopack's worker bootstrap loads its chunks with importScripts).
    worker = new Worker(new URL("./isosurface.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<SurfaceReply>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
      clearTimeout(rest);
      rest = setTimeout(() => waiting.size || reset("Unused"), REST_MS);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      reset(e.message || "Surface builder failed");
    };
  }
  const id = nextId++;
  clearTimeout(rest);
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker!.postMessage({ ...m, id } satisfies SurfaceMessage);
  });
}

export interface SurfaceVolume {
  /** Names the volume and moment (its URL and "REF", say). */
  key: string;
  sweeps: Sweep[];
}

async function make(ref: SurfaceVolume, vel: SurfaceVolume | null, job: SurfaceMessage["job"]) {
  const vols = [ref, ...(vel ? [vel] : [])];
  for (let attempt = 0; attempt < 2; attempt++) {
    const volumes = vols.filter((v) => !sent.has(v.key));
    // Marked before the answer: messages arrive in order, so a request sent meanwhile finds them there.
    for (const v of volumes) sent.add(v.key);
    while (sent.size > 8) sent.delete(sent.values().next().value!);
    const r = await post({ volumes, ref: ref.key, vel: vel?.key ?? null, job });
    if (r.ok) return r.made;
    if (!r.missing) throw new Error(r.error);
    for (const v of vols) sent.delete(v.key);
  }
  throw new Error("The surface builder lost the volume");
}

/** The shells for a request, from the reflectivity volume (and the velocity one, for velocity shells). */
export const buildSurfacesOffThread = (ref: SurfaceVolume, vel: SurfaceVolume | null, req: SurfaceRequest) => make(ref, vel, { surfaces: req }) as Promise<SurfaceSet>;

/** The volume's points. Where the worker can't, they're made here. */
export async function volumePointsOffThread(ref: SurfaceVolume, o: VolumeOptions): Promise<VolumePoints> {
  try {
    return (await make(ref, null, { points: o })) as VolumePoints;
  } catch {
    const { volumePoints } = await import("./volume-points");
    return volumePoints(ref.sweeps, o);
  }
}
