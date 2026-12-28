"use client";

import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { scanAge, SCAN_NOTE_ZOOM, spotWords, spotWordsBrief } from "@/lib/radar/scan-words";
import { useOwnMap } from "@/store/own-map-store";
import { standsAlone, useStorm3d } from "@/store/storm-3d-store";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

/**
 * Zoomed in to the streets: how old the scan on screen is, and that radar isn't that exact (lib/radar/scan-words.ts).
 * Not a live region: it changes with every frame, and the time bar already says the frame's age to a screen reader.
 */
export function ScanNote({ data, brief = false }: { data: RadarData; /** A line in the phone's one box. */ brief?: boolean }) {
  // Read again with every move of the map, which changes `data`.
  return (data.zoom() ?? 0) >= SCAN_NOTE_ZOOM ? <Note data={data} brief={brief} /> : null;
}

function Note({ data, brief }: { data: RadarData; brief: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
  // Our own radar map and a storm in 3D say their ages themselves, and there it's one radar's scan everywhere.
  const map = useOwnMap((s) => s.state === "shown");
  const own = useStorm3d(standsAlone) || map;
  const frame = loop.frames[loop.index];
  // Over another country's radar the loop is NOAA's only for its times: neither its age nor its size is that picture's.
  if (!frame || loop.foreign) return null;
  if (brief) {
    return (
      <span className="block">
        {!own && <span className="text-ink">{scanAge(frame, data, t)} </span>}
        {spotWordsBrief(frame, fmt.distanceKm, t)}
      </span>
    );
  }
  return (
    <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
      {!own && <span className="text-ink">{scanAge(frame, data, t)} </span>}
      {spotWords(frame, own || data.product.isSite, fmt.distanceKm, t)}
    </p>
  );
}
