"use client";

import { CircleAlert } from "lucide-react";
import { useMemo } from "react";
import { useT } from "@/lib/i18n/use-t";
import { warnedInPicture } from "@/lib/radar/sick-radar-client";
import { Button } from "../ui/button";
import type { RadarData } from "./use-radar-data";
import { useSickLoop } from "./use-sick-loop";

/** Under one radar's picture when it shows the ground instead of the weather (lib/radar/sick-radar.ts). `alerts`: with a warning near the place or in this radar's picture it says that it stays in effect. `brief`: one short line low down, so that on a phone the place and its warning stay in sight. */
export function SickRadarNote({ icao, alerts, brief, setRadar }: { icao: string; alerts: Pick<RadarData["alerts"], "ranked" | "all">; brief: boolean; setRadar: RadarData["setRadar"] }) {
  const t = useT();
  const sick = useSickLoop(icao);
  const warned = useMemo(() => sick === "now" && (alerts.ranked.length > 0 || warnedInPicture(icao, alerts.all)), [sick, icao, alerts.ranked, alerts.all]);
  if (!sick) return null;
  const past = sick === "past" && t("Some of the older pictures here are probably not weather.");
  if (brief) {
    return (
      <p role="status" className="overlay -mb-2 px-2 py-0.5 text-[0.6875rem] leading-[1.35] text-ink">
        {past || t("Much of this is probably not weather.")}
        {warned && ` ${t("The warnings stay in effect.")}`}
      </p>
    );
  }
  return (
    <p role="status" className="overlay flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-xs text-ink">
      <span className="flex min-w-0 items-start gap-2">
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
        <span>{past || t("Much of what this radar shows is probably not weather. Look at the national map.")}{warned && ` ${t("The warnings stay in effect.")}`}</span>
      </span>
      {!past && (
        <Button size="sm" onClick={() => setRadar({ source: "mosaic", family: "reflectivity" })}>
          {t("Show national mosaic")}
        </Button>
      )}
    </p>
  );
}
