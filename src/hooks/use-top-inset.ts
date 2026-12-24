"use client";

import { useEffect, useState } from "react";

/** How far the phone's clock or its camera reaches into the page from the top, in pixels; 0 in a browser window and in full screen. */
export function useTopInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
    document.documentElement.appendChild(probe);
    const ro = new ResizeObserver(() => setInset(probe.getBoundingClientRect().height));
    ro.observe(probe);
    return () => {
      ro.disconnect();
      probe.remove();
    };
  }, []);
  return inset;
}
