"use client";

import { CircleAlert } from "lucide-react";
import { useMemo } from "react";
import { useSickRadar } from "@/hooks/use-sick-radar";
import { nearAlerts } from "@/lib/abroad";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { frameAt, syncTime, useProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { getSite } from "@/lib/radar/site-utils";
import { useSickOnAir } from "@/store/sick-radar-store";
import { usePro } from "./pro-context";

/** How far from the radar a warning is in its picture. */
const PICTURE_KM = 230;

/** In a panel whose radar shows the ground instead of the weather, whichever beam and product it is (lib/radar/sick-radar.ts). */
export function SickRadarLine({ icao, frames, alerts, className }: { icao: string; frames: readonly RadarFrame[]; /** The warnings there are, wherever: those in this radar's picture count. */ alerts: readonly WeatherAlert[]; className?: string }) {
  const t = useT();
  const { sync, onAir } = usePro();
  const times = frames.map((f) => f.time);
  const at = useProSync(sync, (s) => frameAt(times, syncTime(s)));
  const playing = useProSync(sync, (s) => s.playing);
  const { onScreen: sick } = useSickRadar(icao, times, playing, times[at]);
  useSickOnAir(!!onAir && sick);
  const radar = getSite(icao);
  const warned = useMemo(() => sick && !!radar && nearAlerts(alerts, [], radar, PICTURE_KM).length > 0, [sick, radar, alerts]);
  if (!sick || onAir) return null;
  return (
    <p role="status" className={className}>
      <CircleAlert className="mr-1 inline size-3 align-[-2px] text-caution" aria-hidden />
      {t("Much of what this radar shows is probably not weather. Look at the national map.")}
      {warned && ` ${t("The warnings stay in effect.")}`}
    </p>
  );
}
