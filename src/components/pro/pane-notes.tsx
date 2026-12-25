"use client";

import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { usePlaceZone } from "@/hooks/use-place-zone";
import { useT } from "@/lib/i18n/use-t";
import type { WeatherAlert } from "@/lib/api/types";
import { frameAt, syncTime, useProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { scanAge, SCAN_NOTE_ZOOM, spotWords } from "@/lib/radar/scan-words";
import { deviceSavesData, GROUND_YEARS, overUS, sharpGround } from "@/lib/radar/sharp-ground";
import { cn } from "@/lib/utils";
import { untilIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { usePro } from "./pro-context";
import { SickRadarLine } from "./sick-radar-line";

const NO_ALERTS: readonly WeatherAlert[] = [];
const BOX = "rounded-[4px] bg-canvas/80 px-1.5 py-0.5";

interface Props {
  frames: readonly RadarFrame[];
  /** One radar's picture, not one made from many. */
  oneRadar: boolean;
}

/**
 * The radar page's notes, small, in a panel that's zoomed in: how old the satellite map's pictures are
 * (radar/ground-note.tsx), and from the streets on how old the scan is (radar/scan-note.tsx). And at every zoom, that
 * the wind on screen may still change.
 */
export function PaneNotes({ photos, scan, radar = null, alerts = NO_ALERTS, cellsOld = null, ...props }: Props & { /** The panel shows storm cells, and the list from then is too old to draw. */ cellsOld?: number | null; /** The satellite map is on. */ photos: boolean; /** The panel shows a radar's scans. */ scan: boolean; /** The one radar they are from, live. */ radar?: string | null; alerts?: readonly WeatherAlert[] }) {
  const t = useT();
  const { sync } = usePro();
  const close = useProSync(sync, (s) => scan && s.camera.zoom >= SCAN_NOTE_ZOOM);
  const old = useProSync(sync, (s) => {
    const { lng, lat, zoom } = s.camera;
    return photos && zoom >= sharpGround(deviceSavesData()).from && overUS({ west: lng, east: lng, south: lat, north: lat });
  });
  const { frames } = props;
  const checking = useProSync(sync, (s) => scan && frames.some((f) => f.windCheck === "running") && frames[frameAt(frames.map((f) => f.time), syncTime(s))]?.windCheck === "running");
  if (!close && !old && !checking && !radar && cellsOld == null) return null;
  return (
    // Above the legend, clear of the zoom buttons; not in a panel so low that they would be in the way, but for the one that says the picture is wrong.
    <div className="pointer-events-none absolute right-12 bottom-10 left-1.5 z-[5] flex flex-col items-start gap-1 text-[11px] leading-snug text-ink-2 tabular [&>*:not([role=status])]:[@container_(height<200px)]:hidden">
      {radar && <SickRadarLine icao={radar} frames={frames} alerts={alerts} className={cn(BOX, "bg-canvas/95 text-ink")} />}
      {/* Mostly it takes a moment, and then it needn't be said. */}
      {checking && <p className={cn(BOX, "transition-opacity delay-1000 starting:opacity-0")}>{t("Checking wind directions…")}</p>}
      {cellsOld != null && <OldCells at={cellsOld} />}
      {old && <p className={BOX}>{t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)}</p>}
      {close && <Note {...props} />}
    </div>
  );
}

/** Without it a map that has lost its storms would pass for one without any. */
function OldCells({ at }: { at: number }) {
  const t = useT();
  const now = useNow(30_000);
  const timeZone = usePlaceZone() ?? undefined;
  return <p role="status" className={cn(BOX, "bg-canvas/95 text-ink")}>{t("The list of storms is from {time}, too old to show where they are now.", { time: untilIn(timeZone, at, now, t) })}</p>;
}

function Note({ frames, oneRadar }: Props) {
  const t = useT();
  const fmt = useFormat();
  const { sync } = usePro();
  const time = useProSync(sync, syncTime);
  const liveNow = useNow(30_000);
  const archiveAt = useAppStore((s) => s.archiveAt);
  const timeZone = usePlaceZone() ?? undefined;
  const frame = frames[frameAt(frames.map((f) => f.time), time)];
  if (!frame) return null;
  return (
    <p className={BOX}>
      <span className="text-ink">{scanAge(frame, { now: archiveAt ?? liveNow, timeZone, archived: archiveAt != null }, t)}</span> {spotWords(frame, oneRadar, fmt.distanceKm, t)}
    </p>
  );
}
