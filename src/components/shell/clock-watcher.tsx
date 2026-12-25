"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { startClock } from "@/lib/clock-tick";
import { onWake, watchClock } from "@/lib/device-clock";

/** Two clocks are compared, nothing more: a warning that came while the device slept waits for this. */
const LOOK_EVERY_MS = 2_000;
/** By then an answer to something else has usually told the time. */
const FIRST_MS = 2_000;

/** After sleep: what a page asks for when it's looked at again, the warnings first and anew. A question from before may never be answered. Nobody looks at a hidden one. */
export function askAfterSleep(qc: QueryClient) {
  if (document.visibilityState !== "visible") return;
  void qc.invalidateQueries({ queryKey: ["alerts"] });
  qc.getQueryCache().onFocus();
}

/** Headless: finds out whether this device's clock is wrong, and again when somebody sets it, and when the device slept (lib/device-clock.ts). */
export function ClockWatcher() {
  const qc = useQueryClient();
  useEffect(() => {
    const { look, stop } = watchClock(() => void qc.invalidateQueries());
    const first = setTimeout(look, FIRST_MS);
    const stopTicks = startClock(look, LOOK_EVERY_MS);
    const stopWake = onWake(() => askAfterSleep(qc));
    return () => {
      clearTimeout(first);
      stopTicks();
      stopWake();
      stop();
    };
  }, [qc]);
  return null;
}
