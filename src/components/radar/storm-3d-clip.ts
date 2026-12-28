import type { RadarLoop } from "@/hooks/use-radar-loop";
import type { Translator } from "@/lib/i18n/core";
import type { FrameSays } from "@/lib/radar/export-loop";
import type { Storm3dCell } from "@/store/storm-3d-store";

// A clip while a storm stands in 3D. It's one scan: the flat radar moving on under it would show two times at once. So one picture.

/** The scan is NOAA's own file; the flat map around it can be from either. */
const CREDIT = "Storm Central · NEXRAD via NOAA and Iowa Environmental Mesonet";
/** A storm in 3D in the caption, under its own scan's time and date. An old one says so. */
export const stormSays = ({ cell, time }: { cell: Storm3dCell; time: number }, t: Translator): FrameSays => ({ title: cell.replay ? t("Replay: {name}, storm in 3D, {site} radar", { name: cell.replay.name, site: cell.icao }) : t("Storm in 3D, {site} radar", { site: cell.icao }), credit: CREDIT, time });
/** The loop as if it had only the frame that's on the map. */
export function onlyThis(loop: RadarLoop): RadarLoop {
  const frame = loop.frames[loop.index];
  if (!frame) return loop;
  return { ...loop, frames: [frame], ready: [loop.ready[loop.index] ?? false], index: 0, buffered: 1, setIndex: () => loop.setIndex(loop.index) };
}
