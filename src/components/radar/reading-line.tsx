"use client";

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useRadarReading } from "@/hooks/use-radar-reading";
import type { ReadingSaid } from "@/lib/radar/reading-words";
import { cn } from "@/lib/utils";
import { useLoop } from "./loop-context";

const useSaid = create<{ said: ReadingSaid | null }>(() => ({ said: null }));
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 15_000;

/**
 * Works out what the radar shows around the place, once for the page, and tells a screen reader when that changes in
 * meaning: not with every scan, and not when only the minutes count down.
 */
export function RadarReading({ archived }: { archived: boolean }) {
  const { loop } = useLoop();
  const said = useRadarReading(loop, archived);
  const live = useRef<HTMLDivElement>(null);
  const { text = "", meaning = "" } = said ?? {};
  const words = useRef(text);
  useEffect(() => {
    words.current = text;
    useSaid.setState({ said: text ? { text, meaning } : null });
  }, [text, meaning]);
  useEffect(() => () => useSaid.setState({ said: null }), []);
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

/** The sentence alone, where something else draws it. */
export const useReadingText = () => useSaid((s) => s.said?.text);

/** The sentence, near the top of Radar's panel. */
export function ReadingLine({ className }: { className?: string }) {
  const said = useSaid((s) => s.said);
  return said && <p className={cn("text-sm leading-[1.25rem] text-ink-2", className)}>{said.text}</p>;
}
