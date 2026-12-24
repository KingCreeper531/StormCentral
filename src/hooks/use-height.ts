"use client";

import { useCallback, useState } from "react";
import { flushSync } from "react-dom";

type Set = (width: number, height: number) => void;
const watched = new WeakMap<Element, Set>();
let observer: ResizeObserver | null = null;
/**
 * One observer for all of them, which draws the page anew at once and one time: the browser asks between laying a page out
 * and painting it. What goes by a measured height (the map's middle, below what covers it) is then right in the very
 * paint the thing itself shows in, and not a moment later.
 */
const watcher = () =>
  (observer ??= new ResizeObserver((entries) =>
    flushSync(() => {
      for (const { target, borderBoxSize } of entries) {
        const [box, el] = [borderBoxSize?.[0], target as HTMLElement];
        watched.get(el)?.(Math.round(box?.inlineSize ?? el.offsetWidth), Math.round(box?.blockSize ?? el.offsetHeight));
      }
    }),
  ));

function watch(el: HTMLElement | null, set: Set) {
  if (!el) return;
  watched.set(el, set);
  watcher().observe(el);
  return () => {
    watched.delete(el);
    watcher().unobserve(el);
  };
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
