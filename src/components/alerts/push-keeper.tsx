"use client";

import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { PUSH_OFFERED } from "@/lib/platform";
import { untilThere } from "@/lib/until-there";

const loadKeeping = untilThere(() => import("./push-keeping").then((m) => m.PushKeeping), true);

/** Switched on here before (lib/push/web-push.ts notes it). */
function switchedOn(): boolean {
  try {
    return localStorage.getItem("stormcentral:push") === "1";
  } catch {
    return false;
  }
}

/** Whether this browser needs any of it. Whoever has it on does also when it's no longer offered: our server still has to forget them. */
export const pushConcerns = () => PUSH_OFFERED || switchedOn();

/** On every page: what keeps warnings going while the app is closed (./push-keeping). Everybody
 * else gets it once the page is quiet, and only where it's offered. */
export function PushKeeper() {
  const quiet = useQuiet();
  // Somebody who tapped a warning is waiting for its place.
  const { Part: Keeping } = usePart(loadKeeping, (PUSH_OFFERED && quiet) || switchedOn());
  return Keeping ? <Keeping /> : null;
}
