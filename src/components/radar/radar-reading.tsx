"use client";

import { useEffect, useRef } from "react";
import { useRadarReading } from "@/hooks/use-radar-reading";
import { useLoop } from "./loop-context";
import { setReading } from "./reading-line";

/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 15_000;

/**
 * Works out what the radar shows around the place, once for the page, and tells a screen reader when that changes in
 * meaning: not with every scan, not when only the minutes count down, and not while a warning is in effect (`warned`),
 * which comes first. Its code loads after the page (reading-line.tsx).
 */
export function Reading({ archived, warned }: { archived: boolean; warned: boolean }) {
  const { loop } = useLoop();
  const said = useRadarReading(loop, archived);
  const live = useRef<HTMLDivElement>(null);
  const words = useRef("");
  useEffect(() => {
    words.current = said?.text ?? "";
    setReading(said);
  }, [said]);
  useEffect(() => () => setReading(null), []);
  // Told once it's complete: not first without the airport's report and then again with it.
  const meaning = (!warned && !said?.waiting && said?.meaning) || "";
  useEffect(() => {
    const el = live.current;
    if (!el || !meaning) return;
    // After the empty region is on the page: text that comes with its region isn't read out.
    let timer = setTimeout(() => {
      el.textContent = words.current;
      timer = setTimeout(() => (el.textContent = ""), CLEAR_MS);
    }, 1000);
    return () => {
      clearTimeout(timer);
      el.textContent = "";
    };
  }, [meaning]);
  return <div ref={live} role="status" className="sr-only print:hidden" />;
}
