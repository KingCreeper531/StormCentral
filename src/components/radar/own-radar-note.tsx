"use client";

import { useIntlTimes } from "@/hooks/radar-queries";
import { useT } from "@/lib/i18n/use-t";
import { type INTL_RADARS, intlMinutes, intlRadarsInView, matchFrames, type MapRadarId } from "@/lib/radar/intl";
import { agoInText } from "@/lib/time";
import { untilIn } from "@/lib/weather/view";
import { type PictureState, useAbroad } from "@/store/abroad-store";
import { useLoop } from "./loop-context";
import type { RadarData } from "./use-radar-data";

const NOTE = "overlay px-2.5 py-1 text-xs text-ink-2 tabular";
/** From here on a picture is told to be old. */
const OLD_MS = 20 * 60_000;

/**
 * Which moment the radar pictures on the map are of that our own server makes (radar/own), and what their stripes mean:
 * Europe's come 4 to 7 minutes after their time, Brazil's some 20, and the loop runs on NOAA's times.
 */
export function OwnRadarNote({ data: d }: { data: RadarData }) {
  const { bbox } = d;
  const states = useAbroad((s) => s.states);
  const { loop } = useLoop();
  const all = intlRadarsInView(bbox && [bbox.west, bbox.south, bbox.east, bbox.north]);
  const lists = useIntlTimes(all.map((r) => r.id), intlMinutes(loop.drawn.frames.map((f) => (f.forecast ? Number.NaN : f.time))));
  const gone = lists.map((q) => q.isError || (q.isSuccess && !q.data.times.length));
  // Then the note about what couldn't be loaded says it for all at once (map-notes.tsx).
  const told = loop.foreign && gone.every(Boolean);
  return all
    .map((r, i) => (r.times === "own" || states[r.id] === "failed") && <When key={r.id} data={d} r={r} list={lists[i]} state={gone[i] && !told ? "failed" : states[r.id]} said={all.slice(0, i).some((o) => states[o.id] === "loading")} />);
}

/** `said`: one before it is loading already, and says so (Italy and the rest of Europe are two pictures side by side). */
function When({ data: d, r, list, state, said }: { data: RadarData; list: ReturnType<typeof useIntlTimes>[number] | undefined; r: (typeof INTL_RADARS)[MapRadarId]; state: PictureState | undefined; said: boolean }) {
  const t = useT();
  const { loop } = useLoop();
  const times = list?.data?.times;
  // An empty map mustn't pass for a dry one. (Not spoken on every round of the loop: the place's own sentence says it too.)
  if (state === "failed") return <p className={NOTE}>{t("The radar for {places} couldn't be loaded.", { places: t(r.country) })}</p>;
  if (list?.isPending) return <p className={NOTE}>{t("Loading radar")}</p>;
  if (!times?.length) return null;
  const shown = loop.frames[loop.index];
  if (shown?.forecast) return null;
  const m = shown ? matchFrames(r, times, [shown.time], r.mayLag) : null;
  const at = m ? m.frames[m.index[0]!]?.time : Date.parse(times.at(-1)!);
  // Measured against the moment the loop shows: an earlier frame isn't old for being earlier.
  const old = at !== undefined && (shown && loop.index < loop.liveCount - 1 ? shown.time : d.now) - at > OLD_MS;
  if (at !== undefined && state === "loading") return said ? null : <p className={NOTE}>{t("Loading radar")}</p>;
  const place = t(r.country);
  const when = at !== undefined && { place, time: untilIn(d.timeZone, at, d.now, t), ago: agoInText(at, d.now, t) };
  return (
    <p className={NOTE}>
      {!when ? t("Radar in {place}: no picture for this time.", { place }) : old ? t("Radar in {place}: {time}, {ago}. That is old: rain has moved since.", when) : t("Radar in {place}: {time}, {ago}. Striped: no radar sees it.", when)}
      {/* INPE's files don't mark what a hill hides, so the map can't stripe it. */}
      {when && r.id === "brazil" && ` ${t("Hills can hide rain from these radars.")}`}
      {/* Their colors come without numbers (own/italy.ts, own/singapore.ts). */}
      {when && (r.id === "italy" || r.id === "singapore") && ` ${t("How strong the rain is there is our estimate.")}`}
    </p>
  );
}
