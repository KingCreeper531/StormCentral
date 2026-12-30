"use client";

import { useRef } from "react";
import { useClearOfWarnings } from "@/hooks/use-clear-of-warnings";
import { cn } from "@/lib/utils";

/** The box of "there's a new version", of the page (./old-page) and of the Android app (./app-update), and of what a link says that can't just open (./layer-link-notice, ./pro-off-notice): it covers no warning, nor Radar's panel (useClearOfWarnings). */
export function Offer({ now, must, className, children, ...rest }: { now?: boolean; must?: boolean; className?: string; children: React.ReactNode; "data-chrome"?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const { is, top } = useClearOfWarnings(box, { now, must });
  return (
    <div
      ref={box}
      role="status"
      className={cn(
        "surface fixed right-4 bottom-[calc(var(--tabbar-h)_+_12px)] left-[calc(var(--rail-w)_+_16px)] z-50 flex items-center gap-3 py-2 pr-2 pl-3 md:right-6 md:bottom-6 md:left-auto md:w-[380px]",
        is === "wait" && "invisible",
        is === "away" && "pointer-events-none opacity-0",
        className,
      )}
      {...rest}
      style={top === null ? undefined : { top, bottom: "auto" }}
    >
      {children}
    </div>
  );
}
