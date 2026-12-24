"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePart } from "@/hooks/use-part";
import { onPushFlag, pushFlag } from "@/lib/push/flag";
import { noteVisit } from "@/lib/push/visits";
import { untilThere } from "@/lib/until-there";

const loadKeeping = untilThere(() => import("./push-keeping").then((m) => m.PushKeeping));

/** On every page: where warnings while the app is closed were switched on, what keeps that going (./push-keeping). */
export function PushKeeper() {
  useEffect(noteVisit, []);
  const on = useSyncExternalStore(onPushFlag, pushFlag, () => false);
  const { Part: Keeping } = usePart(loadKeeping, on);
  return on && Keeping ? <Keeping /> : null;
}
