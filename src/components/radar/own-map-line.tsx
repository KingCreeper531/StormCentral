"use client";

import { useT } from "@/lib/i18n/use-t";
import { ageOf } from "@/lib/radar/joined-basics";
import { useOwnMap, type OwnMapState } from "@/store/own-map-store";
import { ownMapCaption } from "./own-map";

const NOAA_INSTEAD: Partial<Record<OwnMapState, string>> = {
  loading: "Loading our own radar map",
  far: "NOAA's map. Zoom in for our own, with more detail.",
  outside: "NOAA's map. Our own doesn't reach here.",
  west: "NOAA's map. Our own stops at the Rocky Mountains for now.",
  old: "NOAA's map. Our own has no new scans right now.",
  past: "NOAA's map. Our own doesn't go back this far.",
  saving: "NOAA's map. To save data, only the newest picture is our own.",
  slow: "NOAA's map. On a slow connection, only the newest picture is our own.",
  partly: "NOAA's map, partly our own (Experiment).",
  little: "NOAA's map. Our own can't see well here.",
  missing: "NOAA's map. This server doesn't have our own.",
  unable: "NOAA's map. This device can't draw our own.",
};

/**
 * At the foot of the map while our own radar map is switched on: the value under the pointer or where the map was
 * tapped and whose it is, else why NOAA's map is on screen, else (`caption`, where no legend says it) that it's ours.
 */
export function OwnMapLine({ now, caption }: { now: number; caption: boolean }) {
  const t = useT();
  const own = useOwnMap();
  const { state, reading } = own;
  if (reading) {
    const n = reading === "noaa" ? null : ageOf(reading.time, now + own.clock);
    const scanned = reading === "noaa" ? "" : n === null ? reading.radar : t("{radar} scanned {n} min ago", { radar: reading.radar, n });
    return (
      <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
        {reading === "noaa" ? (
          t("NOAA's map here. Our own can't tell at this place.")
        ) : (
          <>
            <b className="font-semibold text-ink">{reading.dbz === null ? t("Nothing here") : `${Math.round(reading.dbz)} dBZ`}</b>. {scanned}
          </>
        )}
      </p>
    );
  }
  const instead = NOAA_INSTEAD[state];
  const text = instead ? t(instead) : caption ? ownMapCaption(own, now, t) : null;
  return text ? (
    // The ages change with every frame: nothing to say out loud.
    <p role={instead && "status"} className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
      {text}
    </p>
  ) : null;
}
