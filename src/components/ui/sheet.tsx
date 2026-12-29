"use client";

import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useMeasure } from "@/hooks/use-measure";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";

export type Detent = "peek" | "half" | "full";
const ORDER: Detent[] = ["peek", "half", "full"];
/** The drag handle's height, and how much taller it is on touch screens (h-5, pointer-coarse:h-7). */
export const HANDLE = 20;
export const TOUCH_HANDLE_EXTRA = 8;

interface SheetProps {
  /** How far it is open (controlled). */
  detent: Detent;
  onDetentChange: (d: Detent) => void;
  /** Always-visible header row (title, tabs, summary). Dragging it moves the sheet. */
  header: React.ReactNode;
  children: React.ReactNode;
  ariaLabel: string;
  /** Visible height (px) of the header strip when peeking. */
  peekHeight: number;
  /** The visible height (px) of each detent, reported whenever the layout changes. */
  onLayout?: (heights: Record<Detent, number>) => void;
  /** Touch: how far (px) above the sheet a press still counts for its handle. Less where something else to press ends close above. */
  handleReach?: number;
  /** Half open the handle takes it down again instead of further up, and is called this. */
  closes?: string | false;
}

function readPx(name: string) {
  const probe = document.createElement("div");
  probe.style.cssText = `position:absolute;visibility:hidden;height:var(${name})`;
  document.body.appendChild(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px;
}

/** Viewport height minus the fixed top bar and tab bar, kept fresh on resize. */
function measureLayout() {
  if (typeof window === "undefined") return { vh: 800, top: 52, bottom: 64 };
  return { vh: window.innerHeight, top: readPx("--topbar-h"), bottom: readPx("--tabbar-h") };
}

function useViewportLayout() {
  const [layout, setLayout] = useState(measureLayout);
  useEffect(() => {
    const on = () => setLayout(measureLayout());
    // (Also when the phone is turned.)
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return layout;
}

/** A phone's bottom sheet above the tab bar, with peek / half / full detents: drag the header or tap the handle. */
export function Sheet({ detent, onDetentChange, header, children, ariaLabel, peekHeight, onLayout, handleReach = 16, closes }: SheetProps) {
  const t = useT();
  const { vh, top, bottom } = useViewportLayout();
  const [headerRef, headerSize] = useMeasure<HTMLDivElement>();
  // The drag handle is taller on touch screens (h-7, not h-5): the peek grows with it, or the
  // header's bottom line would sit under the tab bar.
  const coarse = useMediaQuery("(pointer: coarse)");
  const peek = peekHeight + (coarse ? TOUCH_HANDLE_EXTRA : 0);
  const full = Math.max(peek + 120, vh - top - bottom - 12);
  const heights: Record<Detent, number> = { peek, half: Math.round(full * 0.48), full };
  const rest = full - heights[detent];
  const { ref, grab, style } = useSheetDrag({
    rest,
    end: full - peek,
    letGo: (y, speed) => {
      // Where it would come to with that speed, or nearly.
      const projected = full - (y + speed * 0.18);
      const nearest = ORDER.reduce((a, b) => (Math.abs(heights[b] - projected) < Math.abs(heights[a] - projected) ? b : a));
      return { to: full - heights[nearest], then: nearest === detent ? undefined : () => onDetentChange(nearest) };
    },
  });
  const layoutCb = useRef(onLayout);

  useEffect(() => {
    layoutCb.current = onLayout;
  });

  useEffect(() => {
    layoutCb.current?.({ peek, half: Math.round(full * 0.48), full });
  }, [peek, full]);

  /** What a press on the handle is called where it takes the sheet down. */
  const lowers = detent === "full" ? t("Collapse panel") : detent === "half" && closes;
  // It begins below a warning's bar (shell/warning-in-view), and is only so much shorter as it reaches into that. Shorter by
  // all of the bar at rest too, it went down behind the tab bar with large letters, and nobody could open it. By where it
  // is at the moment (hooks/use-sheet-drag), not where it goes: it would jump up before it closes.
  const height = `calc(${full}px - max(0px, var(--over-h, 0px) - ${vh - top - bottom - full}px - var(--sheet-y, ${rest}px)))`;
  const cycle = () => onDetentChange(lowers ? "peek" : ORDER[ORDER.indexOf(detent) + 1]!);

  return (
    <div ref={ref} data-sheet={full} className="fixed right-0 left-[var(--rail-w)] z-30" style={{ ...style, height, bottom }}>
      {/* The handle is 28 px high under a finger; the unseen strip above its middle makes that 44. */}
      <div aria-hidden className="absolute bottom-full left-1/2 hidden w-40 -translate-x-1/2 touch-none select-none pointer-coarse:block" style={{ height: handleReach }} onPointerDown={grab} onClick={cycle} />
      <section aria-label={ariaLabel} className="on-frame-2 flex h-full flex-col overflow-hidden rounded-t-[var(--radius-sheet)] border-t border-line safe-x">
        <div ref={headerRef} className="shrink-0 touch-none select-none" onPointerDown={grab}>
          <button
            type="button"
            onClick={cycle}
            className="flex h-5 w-full items-center justify-center pointer-coarse:h-7"
            aria-expanded={detent !== "peek"}
            aria-label={lowers || t("Expand panel")}
          >
            <span className="h-1 w-9 rounded-full bg-line-strong" />
          </button>
          {header}
        </div>
        <div
          data-sheet-body
          className={cn("min-h-0 overflow-y-auto overscroll-contain border-t border-line", detent === "peek" && "invisible")}
          // Down to the tab bar, whatever of the sheet lies below its upper edge. (1: the section's border.)
          style={{ height: `calc(100% + ${1 - headerSize.height - rest}px)` }}
        >
          {children}
        </div>
      </section>
    </div>
  );
}
