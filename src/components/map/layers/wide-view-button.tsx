"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import type { FramedView } from "@/lib/map-framer";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "./mark-dom";

/**
 * The way out of a map that opened on a warning (use-warning-frame): the wide view the map opens with on other days,
 * and back. Gone once the person has moved the map themselves, or there's no warning to show. `icon`: the sign alone,
 * for the zoom buttons' box on phones, where a word would cover the storm.
 */
export function WideViewButton({ view, onWide, onWarning, back, icon = false, className }: { view: FramedView; onWide: () => void; onWarning: () => void; /** The way back, when the close view isn't a warning's. */ back?: string; icon?: boolean; className?: string }) {
  const t = useT();
  if (!view) return null;
  const wide = view === "warning";
  const Icon = wide ? Maximize2 : Minimize2;
  const label = wide ? t("Wide view") : (back ?? t("Warning area"));
  if (icon)
    return (
      <button type="button" onClick={wide ? onWide : onWarning} aria-label={label} title={label} className={className}>
        <Icon className="size-[19px]" aria-hidden />
      </button>
    );
  return (
    <button
      type="button"
      data-off-air
      onClick={wide ? onWide : onWarning}
      className={cn("inline-flex min-h-[min(2.25rem,46px)] items-center gap-2 rounded-[var(--radius-control)] border border-frame-line bg-frame px-3.5 text-[min(0.875rem,18px)] font-medium whitespace-nowrap text-frame-ink transition-colors hover:bg-frame-2 pointer-coarse:min-h-11", className)}
      {...MAP_OVERLAY}
    >
      <Icon className="size-[min(1rem,20px)]" aria-hidden />
      {label}
    </button>
  );
}
