"use client";

import { useEffect } from "react";
import { useSickRadar, type Ground } from "@/hooks/use-sick-radar";
import { useSickNow } from "@/store/sick-radar-store";
import { useLoop } from "./loop-context";

/** Whether the radar map's loop of one radar shows the ground. While its newest scan does, the loop has no estimate of the next hour, and never one made from such a scan (use-radar-data.ts). */
export function useSickLoop(icao: string, playing?: boolean): Ground {
  const { loop } = useLoop();
  const scans = loop.frames.slice(0, loop.liveCount);
  // An estimate of the next hour moves the newest scan on.
  const shown = loop.frames[Math.min(loop.index, loop.liveCount - 1)];
  const { onScreen, now, scans: found } = useSickRadar(icao, scans.map((f) => f.time), playing ?? loop.playing, shown?.time);
  useEffect(() => {
    if (found.size) useSickNow.setState({ radar: { icao, now, scans: found } });
  }, [icao, now, found]);
  useEffect(() => () => useSickNow.setState({ radar: null }), [icao]);
  return onScreen;
}
