"use client";

import { CircleAlert } from "lucide-react";
import { useMemo } from "react";
import { useSickRadar } from "@/hooks/use-sick-radar";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { frameAt, syncTime, useProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { warnedInPicture } from "@/lib/radar/sick-radar-client";
import { useSickOnAir } from "@/store/sick-radar-store";
import { usePro } from "./pro-context";

/** In a panel whose radar shows the ground instead of the weather, whichever beam and product it is (lib/radar/sick-radar.ts). */
export function SickRadarLine({ icao, frames, alerts, className }: { icao: string; frames: readonly RadarFrame[]; /** The warnings there are, wherever: those in this radar's picture count. */ alerts: readonly WeatherAlert[]; className?: string }) {
  const t = useT();
  const { sync, onAir } = usePro();
  const times = frames.map((f) => f.time);
  const at = useProSync(sync, (s) => frameAt(times, syncTime(s)));
  const playing = useProSync(sync, (s) => s.playing);
  const { onScreen: sick } = useSickRadar(icao, times, playing, times[at]);
  useSickOnAir(onAir ? sick : null);
  const warned = useMemo(() => sick === "now" && warnedInPicture(icao, alerts), [sick, icao, alerts]);
  if (!sick || onAir) return null;
  return (
    <p role="status" className={className}>
      <CircleAlert className="mr-1 inline size-3 align-[-2px] text-caution" aria-hidden />
      {sick === "past" ? t("Some of the older pictures here are probably not weather.") : t("Much of what this radar shows is probably not weather. Look at the national map.")}
      {warned && ` ${t("The warnings stay in effect.")}`}
    </p>
  );
}
