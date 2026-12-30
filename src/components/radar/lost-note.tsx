"use client";

import { CircleAlert } from "lucide-react";
import { useT } from "@/lib/i18n/use-t";
import type { RadarFrame } from "@/lib/radar/frames";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import type { RadarData } from "./use-radar-data";

/**
 * Nothing but errors came for the picture in view, or the one the loop is going to: the empty map there would pass for a
 * dry one. `part`: only a part of it is missing. `led`: a phone under a warning, whose map has to show the place: one
 * short line there (all of it is read out), above the panel that may lie over the map's foot (`--foot-under`).
 */
export function LostNote({ frame, part, led = false }: { frame: RadarFrame; part: boolean; led?: boolean }) {
  const t = useT();
  return (
    <p role="status" className={cn("overlay flex items-start gap-2 px-3 py-2 text-[min(0.75rem,16px)] leading-[1.33] text-ink-2", led && "-translate-y-(--foot-under,0px) py-1")}>
      <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
      {led && <span aria-hidden>{t(part ? (frame.forecast ? "Part of the forecast is missing" : "Part of the radar is missing") : frame.forecast ? "Forecast pictures missing" : "Radar pictures missing")}</span>}
      <span className={cn(led && "sr-only")}>
        {part ? (
          <>
            {t(frame.forecast ? "Part of the forecast picture didn't load." : "Part of the radar picture didn't load.")}{" "}
            {/* With the largest letters a phone's map has room for the first sentence. */}
            <span className="max-[15rem]:sr-only max-md:in-data-[text=larger]:sr-only">{t(frame.forecast ? "An empty area there doesn't mean it stays dry." : "An empty area there doesn't mean it's dry.")}</span>
          </>
        ) : (
          t(frame.forecast ? "The forecast pictures couldn't be loaded. Trying again automatically." : "The radar pictures couldn't be loaded. Trying again automatically.")
        )}
      </span>
    </p>
  );
}

/** The radar's list came, and there's nothing in it. */
export function NoScans({ icao, setRadar }: { icao: string; setRadar: RadarData["setRadar"] }) {
  const t = useT();
  const [before, after] = t("No recent scans from {site}. The radar may be down for maintenance.").split("{site}");
  return (
    <p role="status" className="overlay flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-xs text-ink-2">
      <span className="flex min-w-0 items-start gap-2">
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
        <span>
          {before}
          <span className="font-mono">{icao}</span>
          {after}
        </span>
      </span>
      <Button size="sm" onClick={() => setRadar({ source: "mosaic", family: "reflectivity" })}>
        {t("Show national mosaic")}
      </Button>
    </p>
  );
}
