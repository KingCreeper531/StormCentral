"use client";

import { useEffect, useState } from "react";

const LATE_MS = 3000;

/**
 * True once the page has been hidden (another tab, a minimized window, or the
 * desktop app tucked away in the tray) for at least `delayMs`, and false again
 * the moment it's shown. The delay keeps a quick Alt-Tab from throwing away
 * work the page will want right back.
 *
 * Electron runs the page with background throttling off (the alert watcher
 * must keep checking from the tray), so a hidden window keeps doing everything
 * a visible one does unless the page itself stops: this is how it knows to.
 */
export function usePageHidden(delayMs = 0): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let due = 0;
    const update = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) setHidden(false);
      else if (delayMs <= 0) setHidden(true);
      else {
        due = Date.now() + delayMs;
        timer = setTimeout(over, delayMs);
      }
    };
    // On the way back a phone that froze the page may run what's overdue before it says the page is shown: that waits a moment more, once.
    const over = () => {
      const late = Date.now() - due > LATE_MS;
      due = Infinity;
      if (late) timer = setTimeout(over, LATE_MS);
      else setHidden(document.hidden);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [delayMs]);
  return hidden;
}
