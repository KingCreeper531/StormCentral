import { trueTime } from "./feeds/true-time";
import { alertsUnknown, STALE_MS } from "./alerts";
import { joinHazards } from "./join-hazards";

/** Whether the hazard map may be missing something: a source that can't be loaded, or shapes that aren't here yet. */
export function hazardsIncomplete({ data, sources }: ReturnType<typeof joinHazards>, now: number): boolean {
  const kept = data?.kept ?? {};
  // A source that failed but still shows its last polygons (`kept`) isn't missing anything yet, while those aren't old.
  return sources.some((q) => alertsUnknown(q, now, STALE_MS)) || !!data?.missing?.length || (data?.failed ?? []).some((s) => !kept[s]) || Object.values(kept).some((at) => now - trueTime(at) > STALE_MS);
}
