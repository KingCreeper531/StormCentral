"use client";

import { useIntlTimes } from "@/hooks/radar-queries";
import { useT } from "@/lib/i18n/use-t";
import { INTL_RADARS, intlMinutes, intlRadarsInView, matchFrames } from "@/lib/radar/intl";
import { agoInText } from "@/lib/time";
import { untilIn } from "@/lib/weather/view";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

const EUROPE = ["opera"] as const;
/** From here on Europe's picture is told to be old. */
const OLD_MS = 20 * 60_000;

/** Which moment Europe's radar on the map is of, and what its stripes mean: it comes 5 to 10 minutes after its time, and the loop runs on NOAA's times. */
export function EuropeNote({ data: d }: { data: RadarData }) {
  const { bbox } = d;
  return bbox && intlRadarsInView([bbox.west, bbox.south, bbox.east, bbox.north]).some((r) => r.id === "opera") ? <When data={d} /> : null;
}

function When({ data: d }: { data: RadarData }) {
  const t = useT();
  const { loop } = useLoop();
  const [list] = useIntlTimes(EUROPE, intlMinutes(loop.drawn.frames.map((f) => (f.forecast ? Number.NaN : f.time))));
  const times = list?.data?.times;
  // Without a list the note about what couldn't be loaded says so (map-notes.tsx).
  if (!times?.length) return null;
  const r = INTL_RADARS.opera;
  const shown = loop.frames[loop.index];
  if (shown?.forecast) return null;
  const m = shown ? matchFrames(r, times, [shown.time], r.mayLag) : null;
  const at = m ? m.frames[m.index[0]!]?.time : Date.parse(times.at(-1)!);
  // Measured against the moment the loop shows: an earlier frame isn't old for being earlier.
  const old = at !== undefined && (shown && loop.index < loop.liveCount - 1 ? shown.time : d.now) - at > OLD_MS;
  const when = at !== undefined && { time: untilIn(d.timeZone, at, d.now, t), ago: agoInText(at, d.now, t) };
  return (
    <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
      {!when ? t("Radar in Europe: no picture for this time.") : old ? t("Radar in Europe: {time}, {ago}. That is old: rain has moved since.", when) : t("Radar in Europe: {time}, {ago}. Striped: no radar sees it.", when)}
    </p>
  );
}
