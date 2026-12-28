"use client";

import { Box } from "lucide-react";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { useT } from "@/lib/i18n/use-t";
import { radarSite } from "@/lib/radar/site-utils";
import { closeStorm3d, showStorm3d, useStorm3d } from "@/store/storm-3d-store";
import { Button } from "../ui/button";
import { useLoop } from "./loop-context";

/** With large text on a phone held sideways no map is in sight: nobody should load megabytes for that. Heights in lines of text. */
const ROOM_REM = 18;
const roomForMap = () => typeof window === "undefined" || window.innerHeight >= ROOM_REM * parseFloat(getComputedStyle(document.documentElement).fontSize);

/** The way to a storm in 3D. What it opens loads only then. */
export function SeeIn3d({ cell }: { cell: StormCell }) {
  const t = useT();
  const on = useStorm3d((s) => s.cell?.id === cell.id);
  const site = radarSite(cell.radar);
  if (!site || (!on && !roomForMap())) return null;
  return (
    <Button className="w-full" onClick={() => (on ? closeStorm3d() : showStorm3d({ id: cell.id, lat: cell.lat, lon: cell.lon, time: Date.parse(cell.time), motion: cell.motion, icao: site.icao }))}>
      <Box className="size-4" aria-hidden />
      {t(on ? "Close the 3D storm" : "See it in 3D over the map")}
    </Button>
  );
}

/** The same for a storm of the archive's list, under its date (archive-strip). The scan is the one nearest to where the time bar stands. */
export function ReplayIn3d({ event }: { event: ArchiveEvent }) {
  const t = useT();
  const { loop } = useLoop();
  const id = `replay-${event.id}`;
  // Its own card closes it: twice would only cover more of the storm.
  const on = useStorm3d((s) => s.cell?.id === id);
  if (on || !roomForMap()) return null;
  // While it plays, whatever moment is on the map just now says nothing: then the one the storm is listed for.
  const at = (loop.playing ? null : loop.frames[loop.index]?.time) ?? Date.parse(event.at);
  return (
    <Button size="sm" className="w-full" onClick={() => showStorm3d({ id, lat: event.lat, lon: event.lon, icao: event.site, replay: { name: t(event.name), at } })}>
      <Box className="size-4" aria-hidden />
      {t("See it in 3D over the map")}
    </Button>
  );
}
