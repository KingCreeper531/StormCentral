"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard focus for a modal panel that isn't a native <dialog>: while it's
 * open, Tab stays inside it, and when it closes, focus goes back to what
 * opened it (unless something else has taken it by then).
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open = true) {
  useEffect(() => {
    if (!open) return;
    const box = ref.current;
    const opener = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
      const at = document.activeElement;
      const first = items[0] ?? box;
      const last = items.at(-1) ?? box;
      const wrapTo = !box.contains(at) ? (e.shiftKey ? last : first) : e.shiftKey && (at === first || at === box) ? last : !e.shiftKey && at === last ? first : null;
      if (!wrapTo) return;
      e.preventDefault();
      wrapTo.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const at = document.activeElement;
      if ((!at || at === document.body || box?.contains(at)) && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [ref, open]);
}
