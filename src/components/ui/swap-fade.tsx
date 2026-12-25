"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** As long as `.swap` in globals.css, and a frame more. */
const LEAVING_MS = 180;

/**
 * One view after another in the same place: when `id` changes the new one fades in and the old one fades out over it,
 * out of the page's flow, so the page has the new one's height at once. The first view is there without a fade.
 */
export function SwapFade({ id, className, children }: { id: string; className?: (id: string) => string | undefined; children: (id: string) => React.ReactNode }) {
  const [views, setViews] = useState<{ id: string; old: string[]; first: boolean }>({ id, old: [], first: true });
  if (views.id !== id) setViews({ id, old: [...views.old.filter((x) => x !== id), views.id], first: false });
  const current = useRef<HTMLDivElement>(null);

  // The old view keeps the place and width it had: those of the new one.
  useLayoutEffect(() => {
    const at = current.current;
    if (!at || getComputedStyle(at).position === "absolute") return; // a map fills its room by itself
    for (const el of at.parentElement!.querySelectorAll<HTMLElement>(":scope > .swap[data-leaving]")) {
      Object.assign(el.style, { position: "absolute", top: `${at.offsetTop}px`, left: `${at.offsetLeft}px`, width: `${at.offsetWidth}px` });
    }
  }, [views]);

  useEffect(() => {
    if (!views.old.length) return;
    const timer = setTimeout(() => setViews((v) => ({ ...v, old: [] })), LEAVING_MS);
    return () => clearTimeout(timer);
  }, [views.old]);

  return [...views.old, views.id].map((x) => {
    const leaving = x !== views.id;
    return (
      <div
        key={x}
        ref={leaving ? undefined : current}
        inert={leaving}
        data-leaving={leaving ? "" : undefined}
        className={cn(!views.first && "swap", className?.(x))}
      >
        {children(x)}
      </div>
    );
  });
}
