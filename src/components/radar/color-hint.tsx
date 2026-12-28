"use client";

import type { Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCanRecolor } from "@/hooks/use-safe-colors";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { IconButton } from "../ui/button";
import type { RadarData } from "./use-radar-data";

const KEY = "stormcentral:color-hint";
const wasClosed = () => {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
};

/**
 * The way to the color-blind safe colors: light, moderate and heavy rain look alike to many. Along the foot of the map,
 * where the notes make room for each other (at the top it lay over the tools), and not there while a warning holds for
 * the place. It's gone from there for good once used or closed, and on a phone (`moved`: its map) once somebody has
 * moved the map: it's small. From then on it stands in the Key (`inKey`), as long as the colors aren't on.
 */
export function ColorLine({ data: d, moved, inKey = false }: { data: RadarData; moved?: MlMap | null; inKey?: boolean }) {
  const t = useT();
  const setRadar = useAppStore((s) => s.setRadar);
  const [state, setState] = useState<"ask" | "on" | "closed">(() => (!inKey && wasClosed() ? "closed" : "ask"));
  const box = useRef<HTMLDivElement>(null);
  const done = (next: "on" | "closed") => {
    setState(next);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* it's asked again next time, then */
    }
  };
  const can = useCanRecolor() && d.product.family === "reflectivity";
  const warned = !inKey && d.alerts.ranked.some((r) => r.inside && /warning/i.test(r.alert.event));
  // Whoever has the safe colors on isn't asked; the words after the press stay.
  const shown = state !== "closed" && can && !warned && !(state === "ask" && d.radar.safeColors);
  const asking = shown && state === "ask";
  useEffect(() => {
    if (!moved || !asking) return;
    // The page moves the map too, without an event of somebody's.
    const start = (e: { originalEvent?: unknown }) => e.originalEvent && done("closed");
    moved.on("movestart", start);
    return () => void moved.off("movestart", start);
  }, [moved, asking]);
  if (!shown) return null;
  return (
    <div ref={box} {...MAP_OVERLAY} className={cn(inKey && "mt-2", "on-frame map-card pointer-events-auto flex w-fit max-w-full items-center text-[0.8125rem] leading-[1.125rem] text-ink-2 max-[15rem]:hidden")}>
      <div role="status" className="min-w-0">
        {state === "on" && <p className="px-2 py-1">{t("Color-blind safe colors are on. You can change that under Layers.")}</p>}
      </div>
      {state === "ask" && (
        <button
          type="button"
          onClick={() => {
            setRadar({ safeColors: true });
            // This button goes: the focus stays in the line.
            box.current?.querySelector<HTMLElement>("button:last-of-type")?.focus();
            done("on");
          }}
          title={t("Color-blind safe colors")}
          className="min-h-7 rounded-[var(--radius-control)] px-2 py-1 text-left text-ink underline decoration-line-strong underline-offset-2 hover:bg-surface-3 pointer-coarse:min-h-11"
        >
          {t("Colors hard to tell apart?")}
        </button>
      )}
      {!inKey && (
        <IconButton
          size="sm"
          label={t("Close")}
          onClick={(e) => {
            done("closed");
            // From a keyboard: on to the map, not back to the top of the page.
            if (!e.detail) document.querySelector<HTMLElement>(".maplibregl-canvas")?.focus({ preventScroll: true });
          }}
          className="shrink-0"
        >
          <X className="size-3.5" aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
