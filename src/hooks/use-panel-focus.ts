"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Keyboard focus for a panel that leaves the page usable (a detail beside the map, a small menu): it goes into the
 * panel when it opens, and back to what opened it when it closes, unless something else has it by then. `key`: what
 * the panel shows; another thing in the same panel takes the focus again but keeps the first opener. `scrollBack`:
 * the panel takes the place of the list its opener is in: it starts at its top, and the list is where it was when it comes back.
 */
export function usePanelFocus(ref: RefObject<HTMLElement | null>, key: string, { scrollBack = false }: { scrollBack?: boolean } = {}) {
  // Read before the panel is there: a short one takes the list's place, and the way down is lost.
  const [top] = useState(() => (scrollBack ? document.querySelector("[data-sheet-body]")?.scrollTop : undefined));
  useEffect(() => {
    const opener = document.activeElement;
    const box = ref.current;
    const body = box?.parentElement;
    return () => {
      const at = document.activeElement;
      if ((!at || at === document.body || !at.isConnected || box?.contains(at)) && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: !scrollBack });
      // Safari gives a pressed button no focus to go back to.
      if (body && top) body.scrollTop = top;
    };
  }, [ref, scrollBack, top]);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    // From its first line, however far down the list was.
    if (scrollBack) ref.current?.parentElement?.scrollTo(0, 0);
  }, [ref, key, scrollBack]);
}
