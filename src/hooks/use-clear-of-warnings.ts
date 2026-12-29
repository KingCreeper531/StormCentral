"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { WarningLine } from "@/lib/first-visit";
import { warningLines } from "./use-question-room";

type Box = Pick<DOMRect, "top" | "bottom" | "left" | "right">;

/** The page can change under the box for many reasons (a warning comes, the forecast loads, larger text): it looks this often. */
const LOOK_MS = 400;

/** An offer that can wait comes only while no warning is in view, and later goes from whatever line it would cover. */
export const mayShow = (box: Box, lines: readonly WarningLine[], height: number, shown: boolean): boolean =>
  shown ? !lines.some((l) => l.left < box.right && l.right > box.left && l.top < box.bottom && l.bottom > box.top) : !lines.some((l) => l.bottom > 0 && l.top < height);

/** Whether the box may be seen; "No warnings" doesn't hold it back. It stays in its place unseen until then, so that it can be measured. */
export function useClearOfWarnings(box: RefObject<HTMLElement | null>): boolean {
  const [clear, setClear] = useState(false);
  const shown = useRef(false);
  useEffect(() => {
    const look = () => {
      if (!box.current) return;
      const may = mayShow(box.current.getBoundingClientRect(), warningLines(false), window.innerHeight, shown.current);
      shown.current ||= may;
      setClear(may);
    };
    look();
    const id = setInterval(look, LOOK_MS);
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      clearInterval(id);
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [box]);
  return clear;
}
