"use client";

import { useEffect, useState } from "react";
import { startClock } from "@/lib/clock-tick";

/** Current time, re-rendering every `intervalMs` (aligned to the interval), and at once when the page is looked at again. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => startClock(() => setNow(Date.now()), intervalMs), [intervalMs]);
  return now;
}
