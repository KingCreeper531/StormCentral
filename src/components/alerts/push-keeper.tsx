"use client";

import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { untilThere } from "@/lib/until-there";

const loadKeeping = untilThere(() => import("./push-keeping").then((m) => m.PushKeeping));

/** Switched on here before (lib/push/web-push.ts notes it): somebody who tapped a warning is waiting for its place. */
function switchedOn(): boolean {
  try {
    return localStorage.getItem("stormcentral:push") === "1";
  } catch {
    return false;
  }
}

/** On every page: what keeps warnings going while the app is closed (./push-keeping). Everybody else gets it once the page is quiet. */
export function PushKeeper() {
  const quiet = useQuiet();
  const { Part: Keeping } = usePart(loadKeeping, quiet || switchedOn());
  return Keeping ? <Keeping /> : null;
}
