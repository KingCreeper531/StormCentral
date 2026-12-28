"use client";

import { createContext, useContext, useEffect, useState, type RefObject } from "react";

/** Around a panel whose code came late: what had the focus when it was asked for (null: the code was there at once). */
export const AskedFrom = createContext<RefObject<Element | null>>({ current: null });

/**
 * Keyboard focus for a panel that leaves the page usable (a detail beside the map, a small menu): it goes into the
 * panel when it opens, and back to what opened it when it closes, unless something else has it by then. `key`: what
 * the panel shows; another thing in the same panel takes the focus again but keeps the first opener. `scrollBack`:
 * the panel takes the place of the list its opener is in: it starts at its top, and the list is where it was when it
 * comes back. An opener that is gone by then (a line of the closed sheet) has a twin with the panel's `key` as its
 * `data-back`. A panel that comes late (`AskedFrom`) leaves the focus to whoever types or has opened a dialog by then.
 */
export function usePanelFocus(ref: RefObject<HTMLElement | null>, key: string, { scrollBack = false }: { scrollBack?: boolean } = {}) {
  // Read before the panel is there: a short one takes the list's place, and the way down is lost.
  const [top] = useState(() => (scrollBack ? document.querySelector("[data-sheet-body]")?.scrollTop : undefined));
  const [first] = useState(key);
  useEffect(() => {
    const opener = document.activeElement;
    const box = ref.current;
    const body = box?.parentElement;
    return () => {
      const at = document.activeElement;
      if (!at || at === document.body || !at.isConnected || box?.contains(at))
        (opener instanceof HTMLElement && opener.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>(`[data-back="${CSS.escape(first)}"]`))?.focus({ preventScroll: !scrollBack });
      // Safari gives a pressed button no focus to go back to.
      if (body && top) body.scrollTop = top;
    };
  }, [ref, scrollBack, top, first]);
  const asked = useContext(AskedFrom);
  useEffect(() => {
    const at = document.activeElement;
    if (asked.current && at !== asked.current && at?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
    ref.current?.focus({ preventScroll: true });
    // A small phone's page has moved up to the time bar, whose button brought it: no map and no tool was in sight.
    if (!scrollBack) ref.current?.scrollIntoView({ block: "nearest" });
  }, [ref, key, asked, scrollBack]);
  // From its first line, however far down the list was.
  useEffect(() => {
    if (scrollBack) ref.current?.parentElement?.scrollTo(0, 0);
  }, [ref, key, scrollBack]);
}
