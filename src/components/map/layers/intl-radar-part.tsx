"use client";

/** Other countries' radar on the map. A file of its own, for when some of it is in view: few look there. The note about it comes with it, and map-notes.tsx says when neither can be had. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntlTimes } from "@/hooks/radar-queries";
import { useCanRecolor } from "@/hooks/use-safe-colors";
import { useT } from "@/lib/i18n/use-t";
import { intlMinutes, intlRadarsInView, matchFrames, type IntlRadar, type MapRadarId } from "@/lib/radar/intl";
import { italyFailed } from "@/lib/radar/intl-load";
import { credited } from "@/lib/radar/own/credits";
import { paintedFrames } from "@/lib/radar/recolor-client";
import { useAbroad } from "@/store/abroad-store";
import { MatchedFrames, type MatchedProps } from "./intl-radar-layer";

/** Our server doesn't try a picture that failed any sooner than after 20 seconds (own-radar/service.ts). */
const AGAIN_MS = 25_000;

export { OwnRadarNote } from "../../radar/own-radar-note";

/**
 * Other countries' radar composites under the main loop, time-matched to
 * it: each loop frame shows each source's latest scan at or before that
 * time. Only sources whose coverage is in view are fetched. Without loop
 * times (the US loop failed) each source shows its own latest scan. Canada's
 * is repainted as reflectivity, in the colours of NOAA's beside it (`safe`:
 * the colour-blind safe ones). Those our own server makes come in NOAA's.
 */
export function IntlRadarLayers({ view, loopTimes, index, opacity, crossfadeMs, safe = false, playing = false, shownOnly, going = -1, onWait }: { view: [number, number, number, number] | null; loopTimes: readonly number[]; index: number; opacity: number; crossfadeMs: number; safe?: boolean; playing?: boolean } & Pick<MatchedProps, "shownOnly" | "going" | "onWait">) {
  // (The entries stay the same objects from one pan to the next.)
  const sources: IntlRadar[] = intlRadarsInView(view);
  const hasLoop = loopTimes.some(Number.isFinite);
  const results = useIntlTimes(
    sources.map((s) => s.id),
    intlMinutes(loopTimes),
  );
  const noItaly = sources.some((s, i) => s.id === "italy" && results[i]?.isError && !results[i].isFetching);
  useEffect(() => {
    if (noItaly) italyFailed();
  }, [noItaly]);
  return (
    <>
      {sources.map((s, i) => {
        const times = results[i]?.data?.times ?? [];
        const own = hasLoop ? loopTimes : times.slice(-1).map((t) => Date.parse(t));
        return <MatchedSource key={s.id + !!s.whole} source={s} times={times} loopTimes={own} index={hasLoop ? index : 0} opacity={opacity} crossfadeMs={crossfadeMs} safe={safe} playing={playing} shownOnly={shownOnly} going={hasLoop ? going : -1} onWait={onWait} />;
      })}
    </>
  );
}

function MatchedSource({ source, times: listed, loopTimes, index, opacity, crossfadeMs, safe, playing, shownOnly, going, onWait }: { source: IntlRadar; times: string[]; loopTimes: readonly number[]; index: number; opacity: number; crossfadeMs: number; safe: boolean; playing: boolean; going: number } & Pick<MatchedProps, "shownOnly" | "onWait">) {
  const t = useT();
  // A loop that has grown asks for a longer list: until that's here, the one there was.
  const [last, setLast] = useState(listed);
  if (listed.length && listed !== last) setLast(listed);
  const times = listed.length ? listed : last;
  const matched = useMemo(() => {
    const { frames, index: at } = matchFrames(source, times, loopTimes, source.mayLag ?? source.stepMin * 2 + 2);
    return { frames: credited(source.id, frames, t), index: at };
  }, [source, times, loopTimes, t]);
  const tell = useAbroad((s) => s.tell);
  const again = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tried = useRef(false);
  const onDrawn = useCallback<NonNullable<MatchedProps["onDrawn"]>>(
    (m, now, due, done, bare) => {
      // While the one before still stands, the note mustn't give it the next one's time.
      // An empty square is told of while others are still on their way, and in a loop that plays without a break.
      const state = !now ? "none" : bare?.has(now.id) || (playing && bare?.size) ? "failed" : now !== due || !done.has(now.id) ? "loading" : done.get(now.id) ? "failed" : "in";
      tell(source.id as MapRadarId, state);
      // Not at the first try, which a server that was busy for a moment fails too. Europe's has something for its half.
      if (state === "in") tried.current = false;
      if (state === "failed" && tried.current && source.id === "italy") italyFailed();
      // Not only with the next picture: until then the map would be empty.
      if ([...done.values()].includes(true))
        again.current ??= setTimeout(() => {
          again.current = null;
          tried.current = true;
          m.retry();
        }, AGAIN_MS);
    },
    [tell, source.id, playing],
  );
  useEffect(
    () => () => {
      if (again.current) clearTimeout(again.current);
      again.current = null;
      tell(source.id as MapRadarId, "none");
    },
    [tell, source.id],
  );
  // Reading a picture back gives noise in some browsers: painted from that, rain would stand where there is none. The map says that this radar is missing.
  const missing = !useCanRecolor() && !!source.beyondNoaa;
  const frames = useMemo(() => (missing ? [] : source.beyondNoaa ? paintedFrames(matched.frames, safe ? "safe" : "noaa") : safe && source.times === "own" ? paintedFrames(matched.frames, "safe") : matched.frames), [source, matched, safe, missing]);
  return <MatchedFrames frames={frames} index={missing ? -1 : (matched.index[index] ?? -1)} opacity={opacity} crossfadeMs={crossfadeMs} shownOnly={shownOnly} going={missing ? -1 : (matched.index[going] ?? -1)} onWait={onWait} onDrawn={onDrawn} />;
}
