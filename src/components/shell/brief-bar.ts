import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The browser's text size against a phone's width, as Radar's panel has it (radar/radar-phone: LARGE_REM). */
const LARGE_REM = 13.5;
/** How often it looks again, ms: the panel, the letters and what lies over it change without a word. */
const LOOK_MS = 300;

/** Where the closed panel of a phone's Radar names it. Also while a warning's bar pushes that out of sight for the moment. */
export function namedByPanel(name: string): Element | undefined {
  const sheet = document.querySelector("[data-sheet]");
  if (sheet?.querySelector("section button[aria-expanded]")?.getAttribute("aria-expanded") !== "false") return;
  return [...sheet.querySelectorAll("[data-warning-line=fixed] span")].findLast((s) => s.textContent!.includes(name) && !s.classList.contains("sr-only"));
}

/** Whether it shows this name at the moment, all of it: under no bar, no dialog, and not below the screen. */
export function nameInPanel(name: string): boolean {
  const own = namedByPanel(name);
  if (!own) return false;
  const text = document.createRange();
  text.selectNodeContents(own);
  const lines = [...text.getClientRects()].filter((r) => r.width > 1);
  const there = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest("[data-warning-line=fixed]");
  // The letters' own feet, not the line's: those touch the edge of what comes below.
  return lines.length > 0 && lines.every((r) => [r.top + r.height * 0.2, r.top + r.height * 0.8].every((y) => there(r.left + 2, y) && there(r.right - 2, y)));
}

/** What can change the answer, without anything that this bar's own height changes, or the two would come and go forever. */
function around(): string {
  const sheet = document.querySelector<HTMLElement>("[data-sheet]");
  const line = sheet?.querySelector<HTMLElement>("[data-warning-line=fixed]");
  return [window.innerWidth, window.innerHeight, sheet?.dataset.sheet, sheet?.style.transform, sheet?.querySelector("section button")?.getAttribute("aria-expanded"), line?.offsetHeight, line?.textContent].join("|");
}

/**
 * Whether the slim bar leaves out the warning's name: in letters so large that it kept a phone's map out of reach, and only
 * while Radar's closed panel shows that name. `rem`: 1rem as it's drawn, px. It's tried, and taken back before it's painted
 * where the name isn't in sight with it. "names": the panel is open, or the page is
 * another one. The times stand there, and need the room.
 */
export function useBriefBar(bar: RefObject<HTMLElement | null>, name: string | undefined, rem: number): boolean | "names" {
  const large = !!name && rem > 0 && rem * LARGE_REM >= window.innerWidth;
  /** What it was like when the name wasn't there; empty while the panel still moved, which says nothing for later. */
  const [failed, setFailed] = useState<string | null>(null);
  const brief = large && failed === null;
  const [names, setNames] = useState(false);
  const was = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (!large) return;
    // The panel makes way for the bar as it is now, also where it was tried shorter (`--over-h`, warning-in-view).
    if (bar.current) document.documentElement.style.setProperty("--over-h", `${bar.current.offsetHeight}px`);
    let head: Element | null = null;
    const look = () => {
      // (Turning the phone makes a new panel.)
      const here = document.querySelector("[data-sheet] section button[aria-expanded]")?.parentElement ?? null;
      if (here !== head) {
        watch.disconnect();
        if ((head = here)) watch.observe(head, { subtree: true, childList: true, characterData: true, attributeFilter: ["aria-expanded"] });
      }
      setNames(here?.querySelector("[aria-expanded]")?.getAttribute("aria-expanded") !== "false");
      const at = document.querySelector<HTMLElement>("[data-sheet]")?.style.transform;
      const now = at !== was.current ? "" : around();
      was.current = at;
      if (nameInPanel(name!)) setFailed(null);
      else if (brief) setFailed(now);
      else if (failed !== now) setFailed(null);
    };
    // At once as the panel opens or closes, or its line says something else: until the next look the name was nowhere.
    const watch = new MutationObserver(look);
    look();
    const id = setInterval(look, LOOK_MS);
    return () => {
      clearInterval(id);
      watch.disconnect();
    };
  }, [bar, large, brief, failed, name]);
  return large && names ? "names" : brief;
}
