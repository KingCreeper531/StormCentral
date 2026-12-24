"use client";

import { useEffect, useMemo, useState } from "react";
import { trueNow } from "@/lib/feeds/true-time";
import { deviceSavesData } from "@/lib/radar/sharp-ground";
import { LOOKS_BACK_MS, showsGround } from "@/lib/radar/sick-radar-client";

/** What couldn't be told is asked again after this long, so many times. */
const AGAIN_MS = 60_000;
const TRIES = 5;
const NONE: ReadonlySet<number> = new Set();

/** Whether what's on screen shows the ground: the scan the loop stands on, or any of a loop that's playing, so that the line doesn't come and go with every frame. */
export const groundOnScreen = (sick: ReadonlySet<number>, times: readonly number[], playing: boolean, shown: number | undefined): boolean => (playing ? times.some((t) => sick.has(t)) : shown != null && sick.has(shown));

/**
 * Whether the pictures on screen show the ground instead of the weather. `times`: the loop's scans of one radar, oldest
 * first; `shown`: the one the loop stands on. The newest scan is looked at first, then the others, one after the other.
 */
export function useSickRadar(icao: string, times: readonly number[], playing: boolean, shown: number | undefined): boolean {
  const [found, setFound] = useState<{ icao: string; sick: ReadonlySet<number> }>({ icao, sick: NONE });
  const key = times.join();
  const list = useMemo(() => (key ? key.split(",").map(Number) : []), [key]);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async (todo: readonly number[], tries: number) => {
      const open: number[] = [];
      for (const time of todo) {
        if (trueNow() - time > LOOKS_BACK_MS) continue;
        const sick = await showsGround(icao, time);
        if (!alive) return;
        if (sick === null) open.push(time);
        else if (sick) setFound((f) => ({ icao, sick: new Set([...(f.icao === icao ? f.sick : []), time]) }));
      }
      if (open.length && tries > 1) timer = setTimeout(() => void look(open, tries - 1), AGAIN_MS);
    };
    const newestFirst = [...list].reverse();
    void look(deviceSavesData() ? newestFirst.slice(0, 1) : newestFirst, TRIES);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [icao, list]);
  return groundOnScreen(found.icao === icao ? found.sick : NONE, list, playing, shown);
}
