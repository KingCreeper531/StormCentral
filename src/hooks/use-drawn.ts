"use client";

import { useEffect, useState } from "react";

/**
 * True from right after what's drawn once `when` holds is on the screen, and from then on: for heavy work that can come
 * as a step of its own. What was drawn is seen first, and a tap that waited is answered. Not a transition or a deferred
 * value: those wait for a quiet moment, and with a loop playing there may be none.
 * `what`: when it changes before that, the drawing with the new one counts.
 */
export function useDrawn(when = true, what?: string | boolean): boolean {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (drawn || !when) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => setDrawn(true);
    const frame = requestAnimationFrame(() => (timer = setTimeout(done)));
    // A page in the background draws no frames.
    const anyway = setTimeout(done, 200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(anyway);
    };
  }, [drawn, when, what]);
  return drawn;
}
