"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { WarningLine } from "@/lib/first-visit";
import { warningLines } from "./use-question-room";

type Box = Pick<DOMRect, "top" | "bottom" | "left" | "right">;

/** The page can change under the box for many reasons (a warning comes, the forecast loads, larger text): it looks this often. */
const LOOK_MS = 400;
/** Between the box and what it stands under, px; and how far a press above the sheet still counts for its handle (ui/sheet). */
const GAP = 8;
const REACH = 16;

/** An offer that can wait comes only while no warning is in view, and later goes from whatever line it would cover. */
export const mayShow = (box: Box, lines: readonly Omit<WarningLine, "scrolled" | "fixed">[], height: number, shown: boolean): boolean =>
  shown ? !lines.some((l) => l.left < box.right && l.right > box.left && l.top < box.bottom && l.bottom > box.top) : !lines.some((l) => l.bottom > 0 && l.top < height);

/** On a phone's Radar the foot of the screen is its sheet's: there it stands on the map, under a warning's bar (`over`: the feet of what may stand there), or nowhere when that leaves no room above the sheet's handle. */
export function onMap(over: readonly number[], sheet: number, tall: number): number | null {
  const top = Math.max(...over) + GAP;
  return top + tall <= sheet - REACH ? top : null;
}

/** `wait`: it hasn't been seen yet. `away`: it was, and isn't now. */
export interface Offered {
  is: "wait" | "on" | "away";
  /** Where it stands on Radar's map, px from the top of the screen. Null: at the foot of the page. */
  top: number | null;
}

/**
 * Whether the box may be seen, and where; "No warnings" doesn't hold it back. It stays in the page unseen meanwhile, so
 * that it can be measured, and so that a screen reader that is on it doesn't lose its place. While the keyboard is on it, it
 * stays in sight; and when it's gone for good, the keyboard goes on with the page. `now`: it doesn't wait for a moment without a
 * warning. `must`: it's about a warning itself, and is always seen.
 */
export function useClearOfWarnings(box: RefObject<HTMLElement | null>, { now = false, must = false } = {}): Offered {
  const [offered, setOffered] = useState<Offered>({ is: must ? "on" : "wait", top: null });
  const shown = useRef(now);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => {
      const { height, left, right, top: at, bottom } = el.getBoundingClientRect();
      const foot = (what: string) => document.querySelector(what)?.getBoundingClientRect().bottom ?? 0;
      const sheet = document.querySelector("[data-sheet]")?.getBoundingClientRect().top;
      const top = sheet === undefined ? null : onMap([document.getElementById("main")?.getBoundingClientRect().top ?? 0, foot("[data-slab]"), foot("[data-warning-bar]")], sheet, height);
      // An opened card on the map may be a warning's.
      const cards = [...document.querySelectorAll("main [role=dialog]")].map((c) => c.getBoundingClientRect());
      const there = top === null ? { left, right, top: at, bottom } : { left, right, top, bottom: top + height };
      const may = must || el.contains(el.querySelector(":focus-visible")) || ((sheet === undefined || top !== null) && mayShow(there, [...warningLines(false), ...cards], window.innerHeight, shown.current));
      shown.current ||= may;
      const is = may ? "on" : shown.current ? "away" : "wait";
      setOffered((was) => (was.is === is && was.top === top ? was : { is, top }));
    };
    look();
    const id = setInterval(look, LOOK_MS);
    el.addEventListener("focusin", look);
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      clearInterval(id);
      el.removeEventListener("focusin", look);
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [box, must]);
  useLayoutEffect(() => {
    const el = box.current;
    return () => void (el?.contains(document.activeElement) && document.getElementById("main")?.focus({ preventScroll: true }));
  }, [box]);
  return offered;
}
