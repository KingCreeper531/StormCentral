"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { WarningLine } from "@/lib/first-visit";
import { roomForQuestion } from "@/lib/first-visit-room";

type Room = ReturnType<typeof roomForQuestion>;

/** The page can change under the question for many reasons (a warning comes, the forecast loads, larger text): it looks this often. */
const LOOK_MS = 400;

/** `calm`: those too that say there is none. */
export function warningLines(calm = true): WarningLine[] {
  return [...document.querySelectorAll<HTMLElement>("[data-warning-line]")].flatMap((el) => {
    if (!calm && (el.matches("[data-calm]") || el.querySelector("[data-calm]"))) return [];
    const { top, bottom, left, right } = el.getBoundingClientRect();
    if (right <= left || bottom <= top) return [];
    const fixed = el.dataset.warningLine === "fixed";
    return [{ top, bottom, left, right, scrolled: fixed ? 0 : window.scrollY, fixed }];
  });
}

/**
 * How the question fits on this screen without covering a warning line (roomForQuestion). `foot` marks the lowest it
 * may reach. `content` changes with what's in it: then it's measured whole again, unseen, as at first (null).
 */
export function useQuestionRoom(box: RefObject<HTMLElement | null>, foot: RefObject<HTMLElement | null>, content: string): Room | null {
  const [room, setRoom] = useState<Room | null>(null);
  const whole = useRef<{ box: DOMRect; key: string } | null>(null);
  const as = room?.as ?? "whole";

  useLayoutEffect(() => {
    const look = () => {
      if (!box.current || !foot.current) return;
      const rect = box.current.getBoundingClientRect();
      const key = [content, window.innerWidth, window.innerHeight, getComputedStyle(document.documentElement).fontSize].join();
      if (as === "whole") whole.current = { box: rect, key };
      else if (whole.current?.key !== key) return setRoom(null);
      const next = roomForQuestion({ whole: whole.current.box, bar: rect, foot: foot.current.getBoundingClientRect().bottom, lines: warningLines() });
      // The bar's own size is only known once it's there: unseen until then.
      if (next.as === "bar" && as !== "bar") next.shown = false;
      setRoom((was) => (was && was.as === next.as && was.shown === next.shown && was.bottom === next.bottom ? was : next));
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
  }, [box, foot, content, as]);
  return room;
}
