// What a storm's card says of radar-detected rotation, and the others around it. Apart from lib/tvs-marks, which the map needs before any card is open.
import { haversineKm } from "./geo";
import type { TvsDetection } from "./tvs-marks";
import type { TvsKind } from "./tvs-shape";

/** What it is, in one sentence. What it doesn't say follows it everywhere: TVS_CAUTION. */
export const TVS_MEANING: Record<TvsKind, string> = {
  // The lowest part it can see: far from the radar that is already high up.
  TVS: "The radar found a tight, fast rotation in the lowest part of this storm it can see, called a tornado vortex signature (TVS).",
  ETVS: "The radar found a tight, fast rotation higher up in this storm, called an elevated tornado vortex signature (ETVS).",
};
export const TVS_CAUTION = "Most of these happen without a tornado. Warnings come from the National Weather Service.";
/** All of that where an official warning holds at the storm, or nobody knows: then nothing calms (lib/rotation-rule). */
export const TVS_WARNED = "Warnings come from the National Weather Service.";

/** Radars look at different moments and heights: detections this close to each other may be one rotation. */
export const TVS_NEAR_KM = 15;
/** The other detections around one, nearest first. */
export function tvsNear<T extends TvsDetection>(of: Pick<TvsDetection, "id" | "lat" | "lon">, all: readonly T[]): (T & { apartKm: number })[] {
  return all
    .filter((c) => c.id !== of.id)
    .map((c) => ({ ...c, apartKm: haversineKm(of, c) }))
    .filter((c) => c.apartKm <= TVS_NEAR_KM)
    .sort((a, b) => a.apartKm - b.apartKm);
}
