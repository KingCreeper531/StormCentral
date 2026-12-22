"use client";

import { useCallback, useState } from "react";

/** Border-box height of an element that may mount late or move between parents. */
export function useHeight<T extends HTMLElement>() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const h = Math.round(entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight);
      setHeight((prev) => (prev === h ? prev : h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height] as const;
}
