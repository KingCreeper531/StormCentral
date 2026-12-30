"use client";

import type { PlaceZone } from "@/lib/clock";
import { Info, Maximize2, Pause, Play } from "lucide-react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useT } from "@/lib/i18n/use-t";
import { useCanDraw } from "@/lib/map/can-draw";
import { useFarRadars } from "@/hooks/use-far-radars";
import { intlRadarsInView } from "@/lib/radar/intl";
import { agoInText } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { frameTimeLabel } from "../radar/radar-timeline";

/** When the scan on the map was made, how long ago, and whose picture it is. Without one (`none`), that: a map without rain must not pass for a dry one. */
export function useScanWords(loop: RadarLoop, now: number, timeZone: PlaceZone) {
  const t = useT();
  const frame = loop.frames[loop.index];
  const none = !frame && !loop.isLoading;
  // The Radar page has some other countries' radar; this map doesn't.
  const { lat, lon } = useAppStore((s) => s.location);
  const foreign = useFarRadars([lon, lat, lon, lat]) !== "here" || intlRadarsInView([lon, lat, lon, lat]).length > 0;
  return {
    none,
    time: frameTimeLabel(loop, timeZone, t) ?? (loop.unavailable === "nowhere" ? (foreign ? t("No U.S. radar here") : t("No radar here")) : loop.unavailable === "offline" ? t("No connection for the radar") : none ? t("The radar picture couldn't be loaded") : t("Loading scans")),
    age: frame && loop.going >= 0 && !loop.lost ? t("Loading radar") : frame ? [!frame.forecast && frame.time > now + 300_000 ? null : agoInText(frame.time, now, t), loop.offline ? t("no connection") : loop.holes?.has(frame.id) && t("part of it didn't load")].filter(Boolean).join(", ") : loop.unavailable === "nowhere" ? t("It may rain all the same.") : null,
    source: none ? null : loop.canada && loop.sourceLabel ? t("NOAA and Environment Canada") : loop.area === "conus" && !loop.sourceLabel ? t("NEXRAD national mosaic") : t("NOAA {source} mosaic", { source: "MRMS" }),
  };
}

export function PlayButton({ loop, className, iconClass }: { loop: RadarLoop; className?: string; iconClass?: string }) {
  const t = useT();
  const Icon = loop.playing ? Pause : Play;
  return (
    <button
      type="button"
      onClick={loop.toggle}
      disabled={!useCanDraw() || loop.frames.length < 2}
      aria-label={loop.playing ? t("Pause radar loop") : t("Play radar loop")}
      className={cn("grid shrink-0 place-items-center rounded-[var(--radius-control)] bg-ink text-surface-1 transition-opacity hover:opacity-90 disabled:opacity-40", className)}
    >
      <Icon className={cn("size-[1.0625rem]", iconClass)} strokeWidth={2.4} aria-hidden />
    </button>
  );
}

/** One bar per scan, oldest on the left. Drag along it or use the arrow keys, Home and End. Hollow: still loading. `thin`: a line along an edge, for a phone, with room for a finger above it. */
export function Frames({ loop, now, timeZone, thin, className }: { loop: RadarLoop; now: number; timeZone: PlaceZone; thin?: boolean; className?: string }) {
  const t = useT();
  const n = loop.frames.length;
  const { time, age } = useScanWords(loop, now, timeZone);
  /** `press`: also onto the frame that's showing, which stops the loop there. */
  const scrub = (e: React.PointerEvent<HTMLDivElement>, press = false) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const i = Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n)));
    if (press || i !== loop.index) loop.setIndex(i);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t("Radar frame")}
      aria-valuemin={1}
      aria-valuemax={Math.max(1, n)}
      aria-valuenow={Math.min(n, loop.index + 1)}
      aria-valuetext={age ? `${time}, ${age}` : time}
      className={cn("flex min-w-0 cursor-pointer rounded-[2px]", thin ? "h-6 touch-pan-y gap-[2px]" : "h-[2.125rem] touch-none gap-[3px]", className)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") loop.step(-1);
        else if (e.key === "ArrowRight") loop.step(1);
        else if (e.key === "Home" && n > 0) loop.setIndex(0);
        else if (e.key === "End" && n > 0) loop.setIndex(n - 1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (n === 0 || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        scrub(e, true);
      }}
      onPointerMove={(e) => {
        if (n > 0 && e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
      }}
    >
      {n === 0 && <span aria-hidden className={cn("w-full bg-surface-3", thin ? "mt-auto h-[3px]" : "my-auto h-2 rounded-[1.5px]")} />}
      {loop.frames.map((f, i) => (
        <span key={f.id} className={cn("group flex h-full min-w-0 flex-1", thin ? "items-end" : "items-center")}>
          <span
            aria-hidden
            className={cn(
              "block w-full",
              !thin && "rounded-[1.5px]",
              i === loop.index
                ? cn("bg-ink", thin ? "h-1" : "h-[1.125rem]")
                : cn(thin ? "h-[3px]" : "h-2 group-hover:bg-ink", loop.ready[i] ? "bg-[color-mix(in_srgb,var(--color-ink-2)_70%,var(--color-surface-1))]" : thin ? "bg-line-strong" : "border border-line-strong"),
            )}
          />
        </span>
      ))}
    </div>
  );
}

export function OpenRadar({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn("inline-flex h-[2.125rem] shrink-0 items-center gap-[7px] rounded-[var(--radius-control)] border border-line-strong px-[0.8125rem] text-[0.84375rem] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-surface-3 max-[12rem]:px-2", className)}
    >
      <Maximize2 className="size-[0.9375rem] max-[12rem]:hidden" aria-hidden />
      {t("Open radar")}
    </button>
  );
}

/**
 * Under Daily's map: play, the scan's time and age with its source, the
 * scans, the map's credits, and the way to the full radar. On the frame under
 * a warning, on the page's own surface otherwise. A narrow one (a phone)
 * keeps play, the time and Open radar, with the scans along its top edge.
 */
export function RadarBar({
  loop,
  now,
  timeZone,
  onOpen,
  credits,
  framed,
  className,
}: {
  loop: RadarLoop;
  now: number;
  timeZone: PlaceZone;
  onOpen: () => void;
  /** The map's credits, when this bar opens them; null while there's no map. */
  credits: { open: boolean; toggle: () => void } | null;
  framed: boolean;
  className?: string;
}) {
  const t = useT();
  const { time, age, source, none } = useScanWords(loop, now, timeZone);
  return (
    <div data-chrome className={cn("@container relative shrink-0 border-line md:border-l", framed ? "on-frame border-b" : "border-t bg-surface-1", className)}>
      <Frames loop={loop} now={now} timeZone={timeZone} thin className="absolute inset-x-0 bottom-full z-10 @min-[34rem]:hidden" />
      <div className="flex min-h-12 flex-wrap items-center gap-x-[0.875rem] gap-y-1 px-[0.875rem] text-[0.84375rem] leading-[1.125rem] @max-[34rem]:min-h-[3.25rem] @max-[34rem]:gap-x-[0.6875rem] @max-[34rem]:px-3 @max-[34rem]:text-sm @min-[34rem]:pr-6">
        <PlayButton loop={loop} className="size-[2.125rem] pointer-coarse:size-11 @max-[34rem]:size-11" iconClass="@max-[34rem]:size-5" />
        <p className={cn("min-w-min @max-[34rem]:flex-1", none && "py-1.5")} title={source ?? undefined}>
          <b className={cn("font-[650] text-ink tabular", !none && "whitespace-nowrap @max-[34rem]:text-base")}>{time}</b>{" "}
          <span className="text-ink-2">
            {age && <span className="whitespace-nowrap">{age}</span>}
            <span className="@max-[46rem]:sr-only">
              {age && source && ", "}
              {source}
            </span>
          </span>
        </p>
        <Frames loop={loop} now={now} timeZone={timeZone} className="max-w-[20.625rem] flex-1 @max-[34rem]:hidden" />
        <span className="grow @max-[34rem]:hidden" />
        {credits && (
          <button
            type="button"
            onClick={credits.toggle}
            aria-expanded={credits.open}
            aria-label={t("Map credits")}
            title={t("Map credits")}
            className="-mx-1 grid size-[2.125rem] shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:text-ink pointer-coarse:size-11 @max-[34rem]:hidden"
          >
            <Info className="size-[1.1875rem]" aria-hidden />
          </button>
        )}
        <OpenRadar onOpen={onOpen} className="pointer-coarse:h-11 @max-[34rem]:h-11" />
      </div>
    </div>
  );
}
