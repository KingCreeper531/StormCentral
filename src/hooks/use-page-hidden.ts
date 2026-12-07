"use client";

import { useEffect, useState } from "react";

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
    const update = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) setHidden(false);
      else if (delayMs <= 0) setHidden(true);
      else timer = setTimeout(() => setHidden(document.hidden), delayMs);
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
