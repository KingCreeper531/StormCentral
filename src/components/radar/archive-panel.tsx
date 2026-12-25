"use client";

import { X } from "lucide-react";
import { useRef } from "react";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import type { PlaceZone } from "@/lib/clock";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { IconButton } from "../ui/button";
import { ArchivePicker } from "./archive-picker";

/** Pick a past date, over the map. */
export function ArchivePanel({ timeZone, onEvent, onClose, className }: { timeZone?: PlaceZone; onEvent: (e: ArchiveEvent) => void; onClose: () => void; className?: string }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  usePanelFocus(box, "archive");
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={t("Radar archive")} {...MAP_OVERLAY} data-chrome className={cn("on-frame map-card pointer-events-auto overflow-y-auto overscroll-contain p-3.5 outline-none", className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{t("Radar archive")}</h3>
        <IconButton size="sm" label={t("Close")} onClick={onClose} className="-mr-1.5">
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <ArchivePicker timeZone={timeZone} onEvent={onEvent} />
    </div>
  );
}
