"use client";

import { useEffect, useRef } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { announceLonger, announceOver, type Held } from "@/lib/calm-words";
import { isAnswered } from "@/lib/opening";
import type { Said } from "@/lib/opening-tracks";
import { whenSeen } from "@/lib/when-seen";

/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 20_000;
/** After the alarm (./opening-host, 300 ms), which says the end itself. */
const AFTER_MS = 400;

/**
 * Tells a screen reader, without the alarm, that a warning lasts longer and that it's over: the slab only changes or
 * goes. Loads after the page: neither happens in its first seconds, and the warning itself never waits for it.
 */
export function CalmVoice({ model: { opening: o, place, say }, said, redOnly }: { model: OpeningModel; said: Said; /** For a page that shows nothing but red warnings. */ redOnly: boolean }) {
  const region = useRef<HTMLDivElement>(null);
  const held = useRef<Held>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { lat, lon } = place;
  // Another place: that the last one's isn't in effect here says nothing.
  useEffect(
    () => () => {
      held.current.clear();
      clearTimeout(timer.current);
      if (region.current) region.current.textContent = "";
    },
    [lat, lon],
  );
  const answered = !o.example && isAnswered(o);
  const quiet = !!o.example || (redOnly && o.warning?.level !== "red");
  useEffect(
    () =>
      whenSeen(() => {
        const text = [quiet ? null : announceLonger(o.alerts, said, place, say), announceOver(o.alerts, answered, held.current, place, say, redOnly)].filter(Boolean).join(" ");
        if (!text || !region.current) return;
        region.current.textContent = text;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => region.current && (region.current.textContent = ""), CLEAR_MS);
      }, AFTER_MS),
    [o.alerts, answered, quiet, place, say, said, redOnly],
  );
  return <div ref={region} role="status" className="sr-only print:hidden" />;
}
