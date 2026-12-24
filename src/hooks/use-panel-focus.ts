"use client";

import { createContext, useContext, useEffect, type RefObject } from "react";

/** Around a panel whose code came late: what had the focus when it was asked for (null: the code was there at once). */
export const AskedFrom = createContext<RefObject<Element | null>>({ current: null });

/**
 * Keyboard focus for a panel that leaves the page usable (a detail beside the map, a small menu): it goes into the
 * panel when it opens, and back to what opened it when it closes, unless something else has it by then. `key`: what
 * the panel shows; another thing in the same panel takes the focus again but keeps the first opener. `scrollBack`:
 * the opener is in a list that scrolled meanwhile, so it's brought back into view. A panel that comes late (`AskedFrom`)
 * leaves the focus to whoever types or has opened a dialog by then.
 */
export function usePanelFocus(ref: RefObject<HTMLElement | null>, key: string, { scrollBack = false }: { scrollBack?: boolean } = {}) {
  useEffect(() => {
    const opener = document.activeElement;
    const box = ref.current;
    return () => {
      const at = document.activeElement;
      if ((!at || at === document.body || !at.isConnected || box?.contains(at)) && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: !scrollBack });
    };
  }, [ref, scrollBack]);
  const asked = useContext(AskedFrom);
  useEffect(() => {
    const at = document.activeElement;
    if (asked.current && at !== asked.current && at?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
    ref.current?.focus({ preventScroll: true });
  }, [ref, key, asked]);
}
