"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { startClock } from "@/lib/clock-tick";
import { askTheTime, clockWasSet, onClockChange, serverHasSpoken } from "@/lib/device-clock";

const LOOK_EVERY_MS = 15_000;
/** By then an answer to something else has usually told the time. */
const FIRST_MS = 2_000;

/** Headless: finds out whether this device's clock is wrong, and again when somebody sets it (lib/device-clock.ts). */
export function ClockWatcher() {
  const qc = useQueryClient();
  useEffect(() => {
    let due = false;
    const look = () => {
      if (clockWasSet()) due = true;
      if (!due && serverHasSpoken()) return;
      due = false;
      void askTheTime();
    };
    const first = setTimeout(look, FIRST_MS);
    const stops = [
      startClock(look, LOOK_EVERY_MS),
      // When everything was loaded is noted by the old clock, and so is when to load it again.
      onClockChange(() => void qc.invalidateQueries()),
    ];
    window.addEventListener("online", look);
    return () => {
      clearTimeout(first);
      stops.forEach((stop) => stop());
      window.removeEventListener("online", look);
    };
  }, [qc]);
  return null;
}
