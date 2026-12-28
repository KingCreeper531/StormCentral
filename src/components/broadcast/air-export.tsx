"use client";

import { useCallback, useEffect } from "react";
import type { ExportLoopOptions } from "@/lib/radar/export-loop";
import { mapAlive } from "../map/map-context";
import { LoopExport } from "../radar/on-demand";
import { useAirShared } from "./air-shared";
import { useStudio } from "./studio";

/** A clip is made from the map as it's on screen, and beside the controls that's a small one: it's drawn as fine as the picture on air. */
const FINE = { wide: 1920, tall: 1080 };

/** The loop as a video or GIF with the on-air graphics over every frame. Nobody else moves the loop meanwhile. */
export function AirExport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, map, overlay, setExporting } = useStudio();
  const leads = useAirShared((s) => s.lead != null);
  useEffect(() => {
    setExporting(open);
    return () => setExporting(false);
  }, [open, setExporting]);
  useEffect(() => {
    if (!open || !map) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const need = (h > w ? FINE.tall : FINE.wide) / Math.max(1, w);
    if (need <= map.getPixelRatio()) return;
    map.setPixelRatio(need);
    // Nothing set: the screen's own again, also when the window goes to another one.
    return () => {
      if (mapAlive(map)) map.setPixelRatio(undefined as unknown as number);
    };
  }, [open, map]);
  // As the picture is when a frame is drawn, not when the button was pressed.
  const draw = useCallback<NonNullable<ExportLoopOptions["overlay"]>>((...frame) => overlay.current?.(...frame), [overlay]);
  return <LoopExport data={data} map={map} open={open} onClose={onClose} overlay={draw} playsTo={leads ? "now" : null} noteClass="bottom-6" />;
}
