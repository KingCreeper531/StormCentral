"use client";

import { useCallback, useState } from "react";

function watch(el: HTMLElement | null, set: (width: number, height: number) => void) {
  if (!el) return;
  const ro = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize?.[0];
    set(Math.round(box?.inlineSize ?? el.offsetWidth), Math.round(box?.blockSize ?? el.offsetHeight));
  });
  ro.observe(el);
  return () => ro.disconnect();
}

/** Border-box height of an element that may mount late or move between parents. A new width alone doesn't render again. */
export function useHeight<T extends HTMLElement>() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((el: T | null) => watch(el, (_, h) => setHeight(h)), []);
  return [ref, height] as const;
}

/** The same with its width. */
export function useSize<T extends HTMLElement>() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((el: T | null) => watch(el, (width, height) => setSize((s) => (s.width === width && s.height === height ? s : { width, height }))), []);
  return [ref, size] as const;
}
