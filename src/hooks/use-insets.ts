"use client";

import { useEffect, useState } from "react";

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** How far the phone's clock, its camera, its round corners and its own bars reach into the page from each side, in pixels; 0 in a browser window and in full screen. */
export function useInsets(): Insets {
  const [insets, setInsets] = useState(NONE);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const probe = document.createElement("div");
    // Two of them as its size and two as its padding: turned the other way round it changes too.
    probe.style.cssText =
      "position:fixed;top:0;left:0;box-sizing:content-box;width:env(safe-area-inset-left,0px);height:env(safe-area-inset-top,0px);padding:0 env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) 0;visibility:hidden;pointer-events:none";
    document.documentElement.appendChild(probe);
    const read = () => {
      const s = getComputedStyle(probe);
      const next = { top: parseFloat(s.height) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.width) || 0 };
      setInsets((was) => (was.top === next.top && was.right === next.right && was.bottom === next.bottom && was.left === next.left ? was : next));
    };
    const ro = new ResizeObserver(read);
    ro.observe(probe);
    window.addEventListener("resize", read);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", read);
      probe.remove();
    };
  }, []);
  return insets;
}
