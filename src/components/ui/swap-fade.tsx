"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** As long as `.swap` in globals.css, and a frame more. */
const LEAVING_MS = 180;

/**
 * The views that leave keep the place and width they had: those of the new one. A view that comes back while it's still
 * leaving is the same element, with the place it was given then: without taking that off, Radar's page stood a whole
 * screen too low after two quick taps in the bar below, until the next change of page. The new view is seen from its
 * top, however far down the old one was; that one still fades out where it stood on the screen.
 */
export function placeViews(at: HTMLElement) {
  at.style.cssText = "";
  const down = window.scrollY;
  for (const el of at.parentElement!.querySelectorAll<HTMLElement>(":scope > .swap[data-leaving]")) {
    el.style.cssText ||= `top:${at.offsetTop - down}px;left:${at.offsetLeft}px;width:${at.offsetWidth}px`;
    if (down) window.scrollTo({ top: 0, behavior: "instant" });
  }
}

/**
 * One view after another in the same place: when `id` changes the new one fades in and the old one fades out over it,
 * out of the page's flow, so the page has the new one's height at once. The first view is there without a fade.
 */
export function SwapFade({ id, className, children }: { id: string; className?: (id: string) => string | undefined; children: (id: string) => React.ReactNode }) {
  const [views, setViews] = useState<{ id: string; old: string[]; first: boolean }>({ id, old: [], first: true });
  if (views.id !== id) setViews({ id, old: [...views.old.filter((x) => x !== id), views.id], first: false });
  const current = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => placeViews(current.current!), [views]);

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
