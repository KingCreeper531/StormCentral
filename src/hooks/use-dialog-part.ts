"use client";

import { useEffect, useState } from "react";
import { usePart } from "./use-part";
import { useSoon } from "./use-soon";

const AGAIN_MS = 4000;

/**
 * The code of a dialog that's closed when the page starts: it comes once the page is quiet, with the first press or key
 * (the finger is on the button for a moment before the tap counts), or when the dialog opens. A load that fails is tried
 * again until it's there. `now`: don't wait for any of that.
 */
export function useDialogPart<P = object>(load: () => Promise<React.ComponentType<P>>, open: boolean, now = false) {
  const soon = useSoon();
  const [touched, setTouched] = useState(false);
  const { Part, failed, retry } = usePart(load, open || now || soon || touched);
  useEffect(() => {
    if (Part || touched) return;
    const touch = () => setTouched(true);
    window.addEventListener("pointerdown", touch, { capture: true, passive: true, once: true });
    window.addEventListener("keydown", touch, { capture: true, once: true });
    return () => {
      window.removeEventListener("pointerdown", touch, { capture: true });
      window.removeEventListener("keydown", touch, { capture: true });
    };
  }, [Part, touched]);
  // Opened just now: at once, whatever went wrong before.
  useEffect(() => {
    if (open) retry();
  }, [open, retry]);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(timer);
  }, [failed, retry]);
  return { Part, failed: failed && open, retry };
}
