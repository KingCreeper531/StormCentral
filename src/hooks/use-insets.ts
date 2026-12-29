"use client";

import { useEffect, useState } from "react";

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

const same = (a: Insets, b: Insets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** Tells them now and whenever one changes. */
export function watchInsets(tell: (insets: Insets) => void): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  const probe = document.createElement("div");
  // Two of them as its size and two as its padding: turned the other way round it changes too.
  probe.style.cssText =
    "position:fixed;top:0;left:0;box-sizing:content-box;width:env(safe-area-inset-left,0px);height:env(safe-area-inset-top,0px);padding:0 env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) 0;visibility:hidden;pointer-events:none";
  document.documentElement.appendChild(probe);
  const read = () => {
    const s = getComputedStyle(probe);
    tell({ top: parseFloat(s.height) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.width) || 0 });
  };
  // Without its padding, and with it: an observer has one box for an element.
  const observers = (["content-box", "border-box"] as const).map((box) => {
    const ro = new ResizeObserver(read);
    ro.observe(probe, { box });
    return ro;
  });
  window.addEventListener("resize", read);
  return () => {
    for (const ro of observers) ro.disconnect();
    window.removeEventListener("resize", read);
    probe.remove();
  };
}

/** How far the phone's clock, its camera, its round corners and its own bars reach into the page from each side, in pixels; 0 in a browser window and in full screen. */
export function useInsets(): Insets {
  const [insets, setInsets] = useState(NONE);
  useEffect(() => watchInsets((next) => setInsets((was) => (same(was, next) ? was : next))), []);
  return insets;
}
