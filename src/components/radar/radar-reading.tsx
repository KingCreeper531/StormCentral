"use client";

import { useEffect, useRef } from "react";
import { useRadarReading } from "@/hooks/use-radar-reading";
import type { Weather } from "@/lib/radar/reading-words";
import { useAppStore } from "@/store/app-store";
import { useLoop } from "./loop-context";
import { setReading } from "./reading-line";

/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 15_000;

/** What was told once isn't told again for this long. Ice and strong storms are, whenever they are back. */
const AGAIN_MS = 30 * 60_000;
const URGENT: readonly Weather[] = ["ice", "storm"];

/**
 * Works out what the radar shows around the place, once for the page, and tells a screen reader when the kind of
 * weather changes: not with every scan, not when only the minutes count down or it gets surer, and not while a warning
 * is in effect (`warned`), which comes first. Weather that comes and goes is told when it's still so half an hour after
 * the last time, so that what was heard last is never left wrong for longer. Its code loads after the page (reading-line.tsx).
 */
export function Reading({ archived, warned }: { archived: boolean; warned: boolean }) {
  const { loop } = useLoop();
  const said = useRadarReading(loop, archived);
  const live = useRef<HTMLDivElement>(null);
  const words = useRef("");
  const place = useAppStore((s) => `${s.location.lat},${s.location.lon}`);
  const told = useRef<{ place: string; last: Weather | null; at: Map<Weather, number> }>({ place: "", last: null, at: new Map() });
  useEffect(() => {
    words.current = said?.text ?? "";
    setReading(said);
  }, [said]);
  useEffect(() => () => setReading(null), []);
  // Told once it's complete: not first without the airport's report and then again with it.
  const weather = !warned && !said?.waiting && said ? said.weather : null;
  useEffect(() => {
    const el = live.current;
    if (told.current.place !== place) told.current = { place, last: null, at: new Map() };
    const { last, at } = told.current;
    if (!el || !weather || weather === last) return;
    const before = at.get(weather);
    const wait = before === undefined || URGENT.includes(weather) ? 0 : before + AGAIN_MS - Date.now();
    // After the empty region is on the page: text that comes with its region isn't read out.
    let timer = setTimeout(() => {
      el.textContent = words.current;
      told.current.last = weather;
      at.set(weather, Date.now());
      timer = setTimeout(() => (el.textContent = ""), CLEAR_MS);
    }, Math.max(1000, wait));
    return () => {
      clearTimeout(timer);
      el.textContent = "";
    };
  }, [weather, place]);
  return <div ref={live} role="status" className="sr-only print:hidden" />;
}
