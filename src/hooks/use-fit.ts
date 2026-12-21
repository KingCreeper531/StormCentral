"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Packs a one-line row tighter until it fits: `data-tight` on it counts up from none to `steps`, and what each step
 * gives up is in the classes (`group-data-tight/…:` for any, `group-data-[tight=2]/…:` for the second). Breakpoints
 * can't know how long the labels are in this language, or how many tabs there are.
 */
export function useFit<T extends HTMLElement>(steps: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const over = () => {
      const end = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
      return (row.lastElementChild?.getBoundingClientRect().right ?? 0) > end + 1;
    };
    const fit = () => {
      delete row.dataset.tight;
      for (let n = 1; n <= steps && over(); n++) row.dataset.tight = String(n);
    };
    fit();
    // The row's own width, and the parts' (other labels, another tab, signing in). A frame later: fitting changes them.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    for (const el of [row, ...row.children]) ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [steps]);
  return ref;
}
