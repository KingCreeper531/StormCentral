"use client";

import { CircleAlert } from "lucide-react";
import { useSickRadar } from "@/hooks/use-sick-radar";
import { useT } from "@/lib/i18n/use-t";
import { Button } from "../ui/button";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

/** Under one radar's picture when it shows the ground instead of the weather (lib/radar/sick-radar.ts). `warned`: there are warnings here, and a false picture is no reason to doubt them. `brief`: two short lines, so that on a phone the place and its warning stay in sight. */
export function SickRadarNote({ icao, warned, brief, setRadar }: { icao: string; warned: boolean; brief: boolean; setRadar: RadarData["setRadar"] }) {
  const t = useT();
  const { loop } = useLoop();
  const scans = loop.frames.slice(0, loop.liveCount);
  // An estimate of the next hour moves the newest scan on.
  const shown = loop.frames[Math.min(loop.index, loop.liveCount - 1)];
  const sick = useSickRadar(icao, scans.map((f) => f.time), loop.playing, shown?.time);
  if (!sick) return null;
  if (brief) {
    return (
      <p role="status" className="overlay px-2 py-1 text-[0.6875rem] leading-[1.35] text-ink">
        {t("Much of this is probably the ground or the sea, not weather.")}
        {warned && ` ${t("The warnings stay in effect.")}`}
      </p>
    );
  }
  return (
    <p role="status" className="overlay flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-xs text-ink">
      <span className="flex min-w-0 items-start gap-2">
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
        <span>{t("Much of what this radar shows is probably the ground or the sea, not weather. Look at the national map.")}{warned && ` ${t("The warnings stay in effect.")}`}</span>
      </span>
      <Button size="sm" onClick={() => setRadar({ source: "mosaic", family: "reflectivity" })}>
        {t("Show national mosaic")}
      </Button>
    </p>
  );
}
