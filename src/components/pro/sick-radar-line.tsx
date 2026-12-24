"use client";

import { CircleAlert } from "lucide-react";
import { useSickRadar } from "@/hooks/use-sick-radar";
import { useT } from "@/lib/i18n/use-t";
import { frameAt, syncTime, useProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { usePro } from "./pro-context";

/** In a panel whose radar shows the ground instead of the weather, whichever beam and product it is (lib/radar/sick-radar.ts). */
export function SickRadarLine({ icao, frames, className }: { icao: string; frames: readonly RadarFrame[]; className?: string }) {
  const t = useT();
  const { sync } = usePro();
  const times = frames.map((f) => f.time);
  const at = useProSync(sync, (s) => frameAt(times, syncTime(s)));
  const playing = useProSync(sync, (s) => s.playing);
  const sick = useSickRadar(icao, times, playing, times[at]);
  if (!sick) return null;
  return (
    <p role="status" className={className}>
      <CircleAlert className="mr-1 inline size-3 align-[-2px] text-caution" aria-hidden />
      {t("This radar is probably showing the ground, not weather. Look at the national map.")}
    </p>
  );
}
