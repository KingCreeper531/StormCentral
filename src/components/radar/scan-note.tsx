"use client";

import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { scanAge, spotWords, spotWordsBrief } from "@/lib/radar/scan-words";
import { GROUND_YEARS } from "@/lib/radar/sharp-ground";
import { useOwnMap } from "@/store/own-map-store";
import { useStorm3d } from "@/store/storm-3d-store";
import { groundInView } from "./ground-note";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

/**
 * Zoomed in to the streets (map-notes asks for it there): how old the scan on screen is, and that radar isn't that exact (lib/radar/scan-words.ts).
 * Not a live region: it changes with every frame, and the time bar already says the frame's age to a screen reader.
 */
export function ScanNote({ data, brief = false }: { data: RadarData; /** A line in the phone's one box. */ brief?: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
  // Our own radar map and a storm in 3D say their ages themselves, and there it's one radar's scan everywhere.
  const map = useOwnMap((s) => s.state === "shown");
  const own = !!useStorm3d((s) => s.says) || map;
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

/** Close in on the satellite map (its code comes once that is on): how old its pictures are, so nobody looks for a storm's damage in them. `brief`: a line in the phone's one box. */
export function GroundNote({ data, brief = false }: { data: RadarData; brief?: boolean }) {
  const t = useT();
  if (!groundInView(data)) return null;
  if (brief) return <span className="block">{t("Ground pictures: {from} to {to}, not today", GROUND_YEARS)}</span>;
  return <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">{t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)}</p>;
}
