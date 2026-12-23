"use client";

import { useCallback, useEffect } from "react";
import type { ExportLoopOptions } from "@/lib/radar/export-loop";
import { LoopExport } from "../radar/on-demand";
import { useStudio } from "./studio";

/** The loop as a video or GIF with the on-air graphics over every frame. Nobody else moves the loop meanwhile. */
export function AirExport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, map, overlay, setExporting } = useStudio();
  useEffect(() => {
    setExporting(open);
    return () => setExporting(false);
  }, [open, setExporting]);
  // As the picture is when a frame is drawn, not when the button was pressed.
  const draw = useCallback<NonNullable<ExportLoopOptions["overlay"]>>((...frame) => overlay.current?.(...frame), [overlay]);
  return <LoopExport data={data} map={map} open={open} onClose={onClose} overlay={draw} noteClass="bottom-6" />;
}
