"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * Where the keyboard goes when a press takes its own button away (Hide, "Show the list", an arrow at its end): left
 * alone it falls back to the top of the page, and a screen reader says nothing. Call the result beside the change with
 * what to look for inside `box`, the first that's there and can be pressed. `detail` is the click's: 0 from a keyboard,
 * where the page follows the focus; nobody with a mouse wants it to jump.
 */
export function useFocusAfter(box: RefObject<HTMLElement | null>) {
  const want = useRef<{ detail: number; selectors: readonly string[] } | null>(null);
  useEffect(() => {
    if (!want.current) return;
    const { detail, selectors } = want.current;
    const to = selectors.map((s) => box.current?.querySelector<HTMLElement>(`:is(${s}):not(:disabled)`)).find(Boolean);
    want.current = null;
    to?.focus({ preventScroll: detail > 0 });
  });
  return useCallback(({ detail }: { detail: number }, ...selectors: string[]) => void (want.current = { detail, selectors }), []);
}
