"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import type { FramedView } from "@/lib/map-framer";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "./mark-dom";

/**
 * The way out of a map that opened on a warning (use-warning-frame): the wide view the map opens with on other days,
 * and back. Gone once the person has moved the map themselves, or there's no warning to show.
 */
export function WideViewButton({ view, onWide, onWarning, back, className }: { view: FramedView; onWide: () => void; onWarning: () => void; /** The way back, when the close view isn't a warning's. */ back?: string; className?: string }) {
  const t = useT();
  if (!view) return null;
  const wide = view === "warning";
  const Icon = wide ? Maximize2 : Minimize2;
  return (
    <button
      type="button"
      onClick={wide ? onWide : onWarning}
      className={cn("inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-frame-line bg-frame px-3.5 text-sm font-medium whitespace-nowrap text-frame-ink transition-colors hover:bg-frame-2 pointer-coarse:min-h-11", className)}
      {...MAP_OVERLAY}
    >
      <Icon className="size-4" aria-hidden />
      {wide ? t("Wide view") : (back ?? t("Warning area"))}
    </button>
  );
}
