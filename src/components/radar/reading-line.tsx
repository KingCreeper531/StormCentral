"use client";

import { create } from "zustand";
import type { OpeningModel } from "@/hooks/use-opening";
import { usePart } from "@/hooks/use-part";
import { actsHere } from "@/lib/opening";
import type { ReadingSaid } from "@/lib/radar/reading-words";
import { cn } from "@/lib/utils";

const useSaid = create<{ said: ReadingSaid | null }>(() => ({ said: null }));
/** What the picture shows at the place, for words beside it that mustn't contradict it; null without a sentence. */
export const useWeatherHere = () => useSaid(({ said }) => said?.weather ?? null);
/** The nearest radar has stopped sending: no picture, and no estimate made of it, can say that it stays dry. */
export const useRadarSilent = () => useSaid(({ said }) => !!said?.silent);
export const setReading = (said: ReadingSaid | null) => useSaid.setState({ said });

/** Whether nothing is said of what falls now: under a warning to act on, with a strong storm overhead ("light rain" or "nothing near" beside it would contradict that), with one lost from sight because its radar has gone silent, or with a storm near the example's place, where its time isn't shown. */
const silent = (m: OpeningModel) => actsHere(m.opening) || m.overhead || m.lost || m.unshown.length > 0;

const loadReading = () => import("./radar-reading").then((m) => m.Reading);
/** Reads the picture for the lines below. Without its code there's no sentence, and nothing else is missing. */
export function RadarReading(props: { archived: boolean; model: OpeningModel }) {
  const { Part } = usePart(loadReading);
  return Part ? <Part {...props} warned={silent(props.model)} /> : null;
}

/** Not drawn while a warning is in effect for the place or storm times are shown: "light rain" under "Take cover now" would play the danger down. */
const drawn = (said: ReadingSaid, m: OpeningModel) => !said.spoken && !silent(m) && !m.tracks.length;

/** The sentence alone, where something else draws it; none when it's for screen readers only. */
export const useReadingText = (m: OpeningModel) => useSaid(({ said }) => (said && drawn(said, m) ? said.text : undefined));

/** The sentence, near the top of Radar's panel. Beside storm times a screen reader still finds it, after them; while a warning is in effect for the place it isn't there at all. */
export function ReadingLine({ model: m, className }: { model: OpeningModel; className?: string }) {
  const said = useSaid((s) => s.said);
  return said && !silent(m) && <p className={drawn(said, m) ? cn("text-sm leading-[1.25rem] text-ink-2", className) : "sr-only"}>{said.text}</p>;
}
