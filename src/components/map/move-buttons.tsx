"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import type { Map as MlMap } from "maplibre-gl";
import { STILL } from "@/hooks/use-media-query";
import { useT } from "@/lib/i18n/use-t";
import { useCanDraw } from "@/lib/map/can-draw";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "./layers/mark-dom";

const WAYS = [
  { label: "Move the map left", Icon: ArrowLeft, x: -1, y: 0 },
  { label: "Move the map up", Icon: ArrowUp, x: 0, y: -1 },
  { label: "Move the map down", Icon: ArrowDown, x: 0, y: 1 },
  { label: "Move the map right", Icon: ArrowRight, x: 1, y: 0 },
] as const;

/** A press moves the map by this much of its shorter side: what was at the edge comes near the middle. */
const STEP = 0.3;

/** Moves the map without a drag, for a finger that can't hold still. Off until it's switched on (radar.moveButtons, in the map's settings); its code comes with it. */
export function MoveButtons({ map, onTouch, className }: { map: MlMap | null; onTouch: () => void; className?: string }) {
  const t = useT();
  const none = !useCanDraw();
  return (
    <div {...MAP_OVERLAY} data-chrome role="group" aria-label={t("Move the map")} className={cn("on-frame map-card flex w-fit divide-x divide-line overflow-hidden", className)}>
      {WAYS.map(({ label, Icon, x, y }) => (
        <button
          key={label}
          type="button"
          aria-label={t(label)}
          title={t(label)}
          disabled={none}
          onClick={(e) => {
            if (!map) return;
            onTouch();
            const { clientWidth, clientHeight } = map.getContainer();
            const by = Math.round(STEP * Math.min(clientWidth, clientHeight));
            map.panBy([x * by, y * by], { duration: window.matchMedia(STILL).matches ? 0 : 200 }, { originalEvent: e.nativeEvent });
          }}
          className="grid size-[min(2.75rem,54px)] place-items-center text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 [--focus-offset:-3px]"
        >
          <Icon className="size-[21px]" aria-hidden />
        </button>
      ))}
    </div>
  );
}
