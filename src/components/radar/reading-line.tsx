"use client";

import { create } from "zustand";
import type { OpeningModel } from "@/hooks/use-opening";
import { usePart } from "@/hooks/use-part";
import type { ReadingSaid } from "@/lib/radar/reading-words";
import { cn } from "@/lib/utils";

const useSaid = create<{ said: ReadingSaid | null }>(() => ({ said: null }));
export const setReading = (said: ReadingSaid | null) => useSaid.setState({ said });

const loadReading = () => import("./radar-reading").then((m) => m.Reading);
/** Reads the picture for the lines below. Without its code there's no sentence, and nothing else is missing. */
export function RadarReading(props: { archived: boolean; warned: boolean }) {
  const { Part } = usePart(loadReading);
  return Part ? <Part {...props} /> : null;
}

/** Not drawn while a warning is in effect for the place or storm times are shown: "light rain" under "Take cover now" would play the danger down. */
const drawn = (said: ReadingSaid, m: OpeningModel) => !said.spoken && !m.opening.warning && !m.tracks.length;

/** The sentence alone, where something else draws it; none when it's for screen readers only. */
export const useReadingText = (m: OpeningModel) => useSaid(({ said }) => (said && drawn(said, m) ? said.text : undefined));

/** The sentence, near the top of Radar's panel. Where it isn't drawn a screen reader still finds it, after what's more urgent. */
export function ReadingLine({ model: m, className }: { model: OpeningModel; className?: string }) {
  const said = useSaid((s) => s.said);
  return said && <p className={drawn(said, m) ? cn("text-sm leading-[1.25rem] text-ink-2", className) : "sr-only"}>{said.text}</p>;
}
