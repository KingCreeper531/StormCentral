"use client";

import { useEffect, useState } from "react";
import { startClock } from "@/lib/clock-tick";
import { lookAtClock, onClockChange, onWake } from "@/lib/device-clock";
import { clockOffset, trueNow } from "@/lib/feeds/true-time";

/** The time of day, right even when this device's clock is wrong (feeds/true-time.ts), re-rendering every `intervalMs` (aligned to the interval), and at once when the page is looked at again or the device wakes. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(trueNow);
  // A warning read before the first drawing (queries: readWarningsFirst) may have told the right time between that and the effect.
  const [known] = useState(clockOffset);
  useEffect(() => {
    const tick = () => setNow(trueNow());
    // A clock that was just set is noticed before anything is hidden by it.
    const stops = [startClock(() => (lookAtClock(), tick()), intervalMs), onClockChange(tick, known), onWake(tick)];
    return () => stops.forEach((stop) => stop());
  }, [intervalMs, known]);
  return now;
}
