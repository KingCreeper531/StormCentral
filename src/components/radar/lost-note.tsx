"use client";

import { CircleAlert } from "lucide-react";
import { Fragment } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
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

/** A translated template with React nodes in its `{placeholders}` (styled text inside a sentence). */
function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((s, i) => (i % 2 ? <Fragment key={i}>{parts[s] ?? `{${s}}`}</Fragment> : s));
}

/** The list of the radar's scans couldn't be had. */
export function NoIndex({ icao, product }: { icao: string | undefined; product: string }) {
  const t = useT();
  return (
    <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-[min(0.75rem,16px)] leading-[1.33] text-ink-2">
      <CircleAlert className="mt-px size-3.5 shrink-0 text-nogo" aria-hidden />
      <span>
        {rich(t("Radar index unavailable for {product}. Try another product or site."), {
          product: (
            <span className="font-mono">
              {icao ?? t("mosaic")} {product}
            </span>
          ),
        })}
      </span>
    </p>
  );
}

const HOUR_MS = 3_600_000;
/** Data is saved: only the newest scan is there until somebody presses Play. */
export function SaverNote({ loop }: { loop: Pick<RadarLoop, "frames" | "liveCount" | "going"> }) {
  const t = useT();
  const hours = Math.round((loop.frames[loop.liveCount - 1]?.time ?? 0) / HOUR_MS - (loop.frames[0]?.time ?? 0) / HOUR_MS);
  return (
    <p role="status" className="overlay px-2.5 py-1 text-xs text-ink-2">
      {loop.going >= 0 ? t("Loading radar") : hours > 1 ? t("Data saver: press Play to load the last {n} hours.", { n: hours }) : t("Data saver: press Play to load the last hour.")}
    </p>
  );
}
