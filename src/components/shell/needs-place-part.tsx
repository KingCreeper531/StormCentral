"use client";

import { usePart } from "@/hooks/use-part";
import { useAlertsStore } from "@/store/alerts-store";

export const loadNeedsPlace = () => import("./needs-place").then((m) => m.NeedsPlaceIfOn);

/** What stands beside the example's name for whoever has notifications on. Few have, without a place of their own: only they load it. */
export function NeedsPlacePart({ className }: { className?: string }) {
  const { Part } = usePart(loadNeedsPlace, useAlertsStore((s) => s.settings.enabled));
  return Part ? <Part className={className} /> : null;
}
