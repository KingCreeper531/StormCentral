"use client";

import { useEffect, useState } from "react";
import { startClock } from "@/lib/clock-tick";
import { lookAtClock, onClockChange } from "@/lib/device-clock";
import { trueNow } from "@/lib/feeds/true-time";

/** The time of day, right even when this device's clock is wrong (feeds/true-time.ts), re-rendering every `intervalMs` (aligned to the interval), and at once when the page is looked at again. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(trueNow);
  useEffect(() => {
    const tick = () => setNow(trueNow());
    // A clock that was just set is noticed before anything is hidden by it.
    const stops = [startClock(() => (lookAtClock(), tick()), intervalMs), onClockChange(tick)];
    return () => stops.forEach((stop) => stop());
  }, [intervalMs]);
  return now;
}
