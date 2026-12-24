"use client";

import { Pause, Play } from "lucide-react";
import { useRef } from "react";
import { useNow } from "@/hooks/use-now";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import { ageText, airTime } from "@/lib/broadcast/model";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useLoop } from "../radar/loop-context";
import { Control } from "./control-bits";
import { togglePlaying } from "./desk-ui";
import { useStudio } from "./studio";

const MOVES: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -6, PageUp: 6 };

/** Plays the loop, or shows one scan of it: one block each, the newest on the right. */
export function LoopBar() {
  const t = useT();
  useTimePrefs();
  const { loop } = useLoop();
  const { data } = useStudio();
  const playing = useAirStore((s) => s.playing);
  const showScan = useAirStore((s) => s.showScan);
  const now = useNow(30_000);
  const bar = useRef<HTMLDivElement>(null);
  const { frames, index, ready } = loop;
  const last = frames.length - 1;
  const frame = frames[index];
  const newest = frames.reduce((m, f, i) => (f.forecast || f.nowcast ? m : i), -1);
  const word = !frame ? "" : data.archived ? t("scan {n} of {total}", { n: index + 1, total: frames.length }) : index === newest ? t("newest scan") : frame.forecast || frame.nowcast ? t("forecast") : ageText(frame.time, now, t);
  const time = frame ? airTime(frame.time, data.timeZone ?? undefined, t) : "";
  const go = (i: number) => {
    const f = frames[Math.max(0, Math.min(last, i))];
    if (f) showScan(f.time);
  };
  const at = (e: React.PointerEvent) => {
    const box = bar.current?.getBoundingClientRect();
    if (box?.width) go(Math.floor(((e.clientX - box.left) / box.width) * frames.length));
  };
  return (
    <div className="flex items-center gap-3.5">
      <Control icon={playing ? <Pause className="size-[18px] shrink-0" aria-hidden /> : <Play className="size-[18px] shrink-0" aria-hidden />} cap="Space" onClick={togglePlaying} className="shrink-0">
        {playing ? t("Pause loop") : t("Play loop")}
      </Control>
      {frame ? (
        <>
          <div
            ref={bar}
            role="slider"
            tabIndex={0}
            aria-label={t("The radar scan on air")}
            aria-valuemin={1}
            aria-valuemax={frames.length}
            aria-valuenow={index + 1}
            aria-valuetext={`${time}, ${word}`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              at(e);
            }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && at(e)}
            onKeyDown={(e) => {
              const by = MOVES[e.key];
              if (by == null && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              e.stopPropagation();
              go(e.key === "Home" ? 0 : e.key === "End" ? last : index + by!);
            }}
            className="flex h-10 min-w-0 flex-1 cursor-pointer touch-none items-center gap-[3px] rounded-[3px]"
          >
            {frames.map((f, i) => (
              <span
                key={f.id}
                className={cn("h-[22px] min-w-0 flex-1 rounded-[2px]", i === index ? "h-[30px] bg-ink" : f.forecast || f.nowcast ? "border border-dashed border-ink-3 bg-surface-2" : ready[i] ? "bg-[color-mix(in_srgb,var(--color-ink-3)_45%,var(--color-surface-1))]" : "bg-surface-3")}
              />
            ))}
          </div>
          <p className="shrink-0 text-right text-[14px] leading-5 whitespace-nowrap text-ink-2 tabular">
            <span className="font-[650] text-ink">{time}</span> {word}
          </p>
        </>
      ) : (
        <p role="status" className="note flex-1">
          {loop.unavailable ? t("No radar right now. The picture says so too.") : t("The radar is loading")}
        </p>
      )}
    </div>
  );
}
