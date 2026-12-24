"use client";

import { usePart } from "@/hooks/use-part";
import type { PlaceKind } from "@/lib/places/places";

const load = () => import("./signs-layer").then((m) => m.SignsLayer);
const loadKey = () => import("./sign-key").then((m) => m.SignKey);

/**
 * The signs of hospitals, airports, schools and homes. Their code comes right after the map's: it's nothing the radar
 * has to wait for, and farther out they aren't there anyway. Without a connection it's asked for again once there is one.
 */
export function Signs(props: { kinds: readonly PlaceKind[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { Part } = usePart(load);
  return Part ? <Part {...props} /> : null;
}

/** The signs in the map's key. */
export function SignsInKey(props: { kinds: readonly PlaceKind[] }) {
  const { Part } = usePart(loadKey);
  return Part ? <Part {...props} /> : null;
}
