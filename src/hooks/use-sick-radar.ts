"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { trueNow } from "@/lib/feeds/true-time";
import { motionPair } from "@/lib/radar/nowcast-view";
import { deviceSavesData } from "@/lib/radar/sharp-ground";
import { canTell, LOOKS_BACK_MS, showsGround } from "@/lib/radar/sick-radar-client";

/** What couldn't be told is asked again after this long, so many times. */
const AGAIN_MS = 60_000;
const TRIES = 5;
const NONE: ReadonlyMap<number, boolean> = new Map();

/**
 * Whether the newest scan that was ever told shows the ground. One that has just come in changes nothing until it's
 * looked at, and a scan needn't be in the loop any more: that keeps only some of them, others with every new one.
 */
export const sickByNow = (sick: ReadonlyMap<number, boolean>): boolean => sick.size > 0 && sick.get(Math.max(...sick.keys())) === true;

/** What the line about it speaks of: what the radar shows (`now`), or only older pictures of a loop whose radar is well again (`past`). */
export type Ground = "now" | "past" | null;

/**
 * Whether what's on screen shows the ground: the scan the loop stands on, or any of a loop that's playing, so that the
 * line doesn't come and go with every frame. While such a loop still has some and its newest look was a well one, only
 * those older pictures are meant: a real storm is in the others.
 */
export function groundOnScreen(sick: ReadonlyMap<number, boolean>, times: readonly number[], playing: boolean, shown: number | undefined): Ground {
  if (!playing) return shown != null && sick.get(shown) ? "now" : null;
  return !times.some((t) => sick.get(t)) ? null : sickByNow(sick) ? "now" : "past";
}

/** The scans no estimate may be made from: those that show the ground, and with `sure` also older ones that nobody has looked at. */
export const notForEstimate = (sick: ReadonlyMap<number, boolean>, times: readonly number[], sure: boolean): number[] => [
  ...[...sick].flatMap(([time, is]) => (is ? [time] : [])),
  ...(sure ? times.slice(0, -1).filter((time) => !sick.has(time)) : []),
];

/**
 * Which scans to look at, first things first: all, or where data is saved the newest and, while none is known to be well,
 * the older one that the estimate of the next hour would measure its motion by.
 */
export function scansToLook(times: readonly number[], sick: ReadonlyMap<number, boolean>, saving: boolean): number[] {
  const newestFirst = [...times].reverse();
  if (!saving || times.length < 2) return newestFirst;
  const newest = newestFirst[0]!;
  const well = newestFirst.some((t) => sick.get(t) === false && newest - t >= 4 * 60_000 && newest - t <= 40 * 60_000);
  const older = well ? null : motionPair(times.map((time) => ({ time })))?.[0].time;
  return older == null ? [newest] : [newest, older];
}

/**
 * Whether the pictures on screen show the ground instead of the weather, whether the newest scan does (`now`), and which
 * ones no estimate may be made from (`scans`). `times`: the loop's scans of one radar, oldest first; `shown`: the one the loop stands on. The
 * newest scan is looked at first, then the others, one after the other. A device that saves data only looks at each
 * newest one and at a single older one, and has no estimate until two were seen to be well.
 */
export function useSickRadar(icao: string, times: readonly number[], playing: boolean, shown: number | undefined): { onScreen: Ground; now: boolean; scans: ReadonlySet<number> } {
  const [found, setFound] = useState<{ icao: string; sick: ReadonlyMap<number, boolean> }>({ icao, sick: NONE });
  const told = useRef(found);
  useEffect(() => void (told.current = found), [found]);
  const key = times.join();
  const list = useMemo(() => (key ? key.split(",").map(Number) : []), [key]);
  const saving = deviceSavesData();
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
        else setFound((f) => (f.icao === icao && f.sick.get(time) === sick ? f : { icao, sick: new Map([...(f.icao === icao ? f.sick : []), [time, sick]]) }));
      }
      if (open.length && tries > 1) timer = setTimeout(() => void look(open, tries - 1), AGAIN_MS);
    };
    void look(scansToLook(list, told.current.icao === icao ? told.current.sick : NONE, saving), TRIES);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [icao, list, saving]);
  const sick = found.icao === icao ? found.sick : NONE;
  // The same set until there's another such scan: an estimate that's being worked out would start again.
  const out = notForEstimate(sick, list, saving && canTell(icao)).join();
  const scans = useMemo(() => new Set(out ? out.split(",").map(Number) : []), [out]);
  return { onScreen: groundOnScreen(sick, list, playing, shown), now: sickByNow(sick), scans };
}
