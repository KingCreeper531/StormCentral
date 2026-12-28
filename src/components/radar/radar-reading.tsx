"use client";

import { useEffect, useMemo, useRef } from "react";
import { useRadarReading } from "@/hooks/use-radar-reading";
import type { OpeningModel } from "@/hooks/use-opening";
import { setOverhead } from "@/hooks/use-overhead";
import { useT } from "@/lib/i18n/use-t";
import { trueNow } from "@/lib/feeds/true-time";
import { useCanDraw } from "@/lib/map/can-draw";
import { pageStorm } from "@/lib/radar/reading-storm";
import { Told } from "@/lib/radar/reading-told";
import { useAppStore } from "@/store/app-store";
import { useLoop } from "./loop-context";
import { setReading } from "./reading-line";

/** This long after the last reading Daily goes by it: the picture is a few minutes old, and what falls moves on. */
const HERE_MS = 15 * 60_000;
const FALLS: ReadonlySet<string> = new Set(["rain", "snow", "mix", "storm"]);
/** The page and a warning's alarm have the first word. */
const NO_MAP_MS = 3_000;
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 15_000;

/** Tells a screen reader once that this device can't draw the map: the words in its place (map-view) are found only by somebody who comes by. */
function NoMap() {
  const t = useT();
  const live = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const say = (text: string) => live.current && (live.current.textContent = text);
    const timers = [setTimeout(say, NO_MAP_MS, t("This device can't draw the map. Forecasts and warnings still work.")), setTimeout(say, NO_MAP_MS + CLEAR_MS, "")];
    return () => timers.forEach(clearTimeout);
  }, [t]);
  return <div ref={live} role="status" className="sr-only print:hidden" />;
}

/**
 * Works out what the radar shows around the place, once for the page, and tells a screen reader of it by the rules in
 * reading-told.ts, but not while a warning is in effect (`warned`), which comes first. Its code loads after the page
 * (reading-line.tsx).
 */
export function Reading({ archived, warned, model: { opening, tracks, place: at, say } }: { archived: boolean; warned: boolean; /** Of the storm it tells of, the same words and the same time here. */ model: Pick<OpeningModel, "opening" | "tracks" | "place" | "say"> }) {
  const { loop } = useLoop();
  const said = useRadarReading(loop, archived, useMemo(() => pageStorm({ opening, tracks, place: at, say }), [opening, tracks, at, say]));
  const live = useRef<HTMLDivElement>(null);
  const words = useRef("");
  const place = useAppStore((s) => `${s.location.lat},${s.location.lon}`);
  const told = useRef({ place: "", by: new Told() });
  useEffect(() => {
    words.current = said?.text ?? "";
    setReading(said);
    const falls = said && FALLS.has(said.weather);
    if (falls || said?.weather === "dry") setOverhead(useAppStore.getState().location, falls ? trueNow() + HERE_MS : 0);
  }, [said]);
  useEffect(() => () => setReading(null), []);
  // Told once it's complete: not first without the airport's report and then again with it.
  const now = warned || said?.waiting ? null : said;
  const clear = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (told.current.place !== place) told.current = { place, by: new Told() };
    const { by } = told.current;
    const wait = now && by.wait(now, Date.now());
    if (!now || wait === null) return;
    // After the empty region is on the page: text that comes with its region isn't read out.
    const timer = setTimeout(() => {
      const el = live.current;
      if (!el) return;
      by.tell(now, Date.now());
      el.textContent = words.current;
      clearTimeout(clear.current);
      clear.current = setTimeout(() => (el.textContent = ""), CLEAR_MS);
    }, Math.max(1000, wait));
    return () => clearTimeout(timer);
  }, [now, place]);
  // What was said of another place, or before a warning, isn't left to be found.
  useEffect(() => {
    const el = live.current;
    return () => {
      clearTimeout(clear.current);
      if (el) el.textContent = "";
    };
  }, [place, warned]);
  const canDraw = useCanDraw();
  return (
    <>
      <div ref={live} role="status" className="sr-only print:hidden" />
      {!canDraw && <NoMap />}
    </>
  );
}
