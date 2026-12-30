"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useT } from "@/lib/i18n/use-t";
import { IconButton } from "../../ui/button";
import { mapAlive, useMapContext } from "../map-context";
import { MAP_OVERLAY } from "./mark-dom";

/** The few words behind a small mark on the map, where the map's tools open. A tap on the map closes it: `onClose` has to leave another mark's card open that the same tap opened. */
export function WaterCard({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const { map } = useMapContext();
  const t = useT();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!mapAlive(map)) return;
    const tap = () => close.current();
    map.on("click", tap);
    return () => void (mapAlive(map) && map.off("click", tap));
  }, [map]);
  useHotkeys({ Escape: onClose }, true);
  return (
    <div
      {...MAP_OVERLAY}
      role="dialog"
      aria-label={title}
      className="on-frame map-card absolute top-[var(--map-tools-top,calc(var(--slab-h,0px)+10px))] left-[var(--map-tools-left,50%)] z-[36] max-h-[calc(100%-var(--slab-h,0px)-var(--sheet-over,0px)-20px)] w-[min(320px,calc(100%-20px))] translate-x-[var(--map-tools-shift,-50%)] overflow-y-auto overscroll-contain py-1.5 pr-1.5 pl-3.5"
    >
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 py-1 text-sm leading-5 font-semibold break-words text-ink">{title}</p>
        <IconButton label={t("Close")} size="sm" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <div className="space-y-1 pr-2 pb-1 text-[0.8125rem] leading-[1.125rem] text-ink-2">{children}</div>
    </div>
  );
}
