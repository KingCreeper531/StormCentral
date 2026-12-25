"use client";

import { CircleAlert } from "lucide-react";
import { useT } from "@/lib/i18n/use-t";
import { useAirStore } from "@/store/air-store";
import { groundOnAir, useSickNow, useSickOnAir } from "@/store/sick-radar-store";
import { Button } from "../ui/button";
import { useSickLoop } from "../radar/use-sick-loop";
import { isThere, usePicture } from "./picture-window";
import { useStudioMaybe } from "./studio";

/** Looks whether the one radar on air shows the ground (lib/radar/sick-radar.ts). It draws nothing: the picture has no words about it. */
export function SickRadarWatch({ icao }: { icao: string }) {
  useSickOnAir(useSickLoop(icao, useAirStore((s) => s.playing)));
  return null;
}

/** At the controls, never in the picture: what the radar on air shows is mostly not weather. From the picture's window too, which has the Pro panels. */
export function SickRadarOnAir() {
  const t = useT();
  const studio = useStudioMaybe();
  const here = useSickNow(groundOnAir);
  const there = usePicture((s) => (!isThere(s.state) ? null : s.news?.sick ? "now" : s.news?.sickBefore ? "past" : null));
  if (!here && !there) return null;
  const past = here !== "now" && there !== "now";
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-caution bg-surface-2 px-3.5 py-2">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-[14.5px] leading-5 text-ink">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden />
        {past ? t("Some of the older pictures here are probably not weather.") : t("Much of what this radar shows is probably not weather. Look at the national map.")}
      </p>
      {studio && !past && (
        <Button size="sm" onClick={() => studio.data.setRadar({ source: "mosaic", family: "reflectivity" })}>
          {t("Show national mosaic")}
        </Button>
      )}
    </div>
  );
}
