"use client";

import { useEffect, useState } from "react";

/**
 * True from right after the first drawing is on the screen: for heavy work that can come as a step of its own. What was
 * drawn is seen first, and a tap that waited is answered. Not a transition or a deferred value: those wait for a quiet
 * moment, and with a loop playing there may be none.
 */
export function useDrawn(): boolean {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (drawn) return;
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
  }, [drawn]);
  return drawn;
}
