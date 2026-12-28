"use client";

import { useEffect, useRef, useState } from "react";

/** The same thing is told again only after this long, as with what the radar shows (lib/radar/reading-told). */
export const AGAIN_MS = 30 * 60_000;
const TELL_MS = 500;
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 15_000;

export interface OnceNote {
  /** What it is, whatever its words: in shorter ones it isn't news. */
  about: string;
  text: string;
}

/** The words of those that weren't told lately. They count as told from now on. */
export function dueNotes(notes: readonly OnceNote[], told: Map<string, number>, now: number): string {
  const due = notes.filter((n) => now - (told.get(n.about) ?? -Infinity) >= AGAIN_MS);
  for (const n of due) told.set(n.about, now);
  return due.map((n) => n.text).join(" ");
}

/** For a screen reader: each of these once when it begins to hold, however often it goes and comes. Render it always, also with none (see Told). */
export function ToldOnce({ notes }: { notes: readonly OnceNote[] }) {
  const [words, setWords] = useState("");
  const told = useRef(new Map<string, number>());
  const latest = useRef(notes);
  useEffect(() => void (latest.current = notes));
  const which = notes.map((n) => n.about).join("|");
  useEffect(() => {
    if (!which) return;
    const timer = setTimeout(() => {
      const due = dueNotes(latest.current, told.current, Date.now());
      if (due) setWords(due);
    }, TELL_MS);
    return () => clearTimeout(timer);
  }, [which]);
  useEffect(() => {
    if (!words) return;
    const timer = setTimeout(() => setWords(""), CLEAR_MS);
    return () => clearTimeout(timer);
  }, [words]);
  return (
    <p role="status" className="sr-only print:hidden">
      {words}
    </p>
  );
}
