"use client";

import { useEffect, useState } from "react";
import { askAgain } from "@/lib/until-there";
import { usePart } from "./use-part";
import { useSoon } from "./use-soon";

const AGAIN_MS = 4000;

/**
 * The code of a dialog that's closed when the page starts: it comes once the page is quiet, with the first press or key
 * (the finger is on the button for a moment before the tap counts), or when the dialog opens. A load that fails is tried
 * again until it's there (without a connection as soon as it's back), unless the server no longer has it (`gone`).
 * `now`: don't wait for any of that.
 */
export function useDialogPart<P = object>(load: () => Promise<React.ComponentType<P>>, open: boolean, now = false) {
  const soon = useSoon();
  const [touched, setTouched] = useState(false);
  const { Part, failed, gone, retry } = usePart(load, open || now || soon || touched);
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
  // Said until the code is there or the dialog closes, not taken back for each new try.
  const [said, setSaid] = useState(false);
  if (said !== (open && (said || failed))) setSaid(!said);
  // Opened just now: at once, whatever went wrong before.
  useEffect(() => {
    if (open) retry();
  }, [open, retry]);
  useEffect(() => {
    if (!failed || gone) return;
    return askAgain(retry, AGAIN_MS);
  }, [failed, gone, retry]);
  return { Part, failed: said, gone, retry };
}
