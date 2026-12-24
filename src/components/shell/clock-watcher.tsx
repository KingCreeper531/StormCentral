"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { startClock } from "@/lib/clock-tick";
import { watchClock } from "@/lib/device-clock";

const LOOK_EVERY_MS = 15_000;
/** By then an answer to something else has usually told the time. */
const FIRST_MS = 2_000;

/** Headless: finds out whether this device's clock is wrong, and again when somebody sets it (lib/device-clock.ts). */
export function ClockWatcher() {
  const qc = useQueryClient();
  useEffect(() => {
    const { look, stop } = watchClock(() => void qc.invalidateQueries());
    const first = setTimeout(look, FIRST_MS);
    const stopTicks = startClock(look, LOOK_EVERY_MS);
    return () => {
      clearTimeout(first);
      stopTicks();
      stop();
    };
  }, [qc]);
  return null;
}
